import { Router, Request, Response } from 'express';
import crypto from 'node:crypto';
import {
  RegisterInputSchema,
  LoginInputSchema,
  RefreshTokenSchema,
  VerifyEmailSchema,
  ForgotPasswordSchema,
  ResetPasswordSchema
} from '@nexvrapay/validation';
import { UserModel, MerchantModel, AuditLogModel, findMerchantByIdDefensive, findUserByIdDefensive } from '../../database/models.js';
import { security } from '../../utils/security.js';
import { ApiResponse, AuthResponse } from '@nexvrapay/api-contracts';
import { authRateLimiter } from '../../middleware/rate-limiter.js';
import { config } from '../../config/index.js';
import { mailerService, buildVerificationEmail, buildPasswordResetEmail } from '../../utils/mailer.js';

function hashOneTimeToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function extractCookie(req: Request, cookieName: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  const match = header.match(new RegExp(`(?:^|;\\s*)${cookieName}=([^;]*)`));
  return match && match[1] ? decodeURIComponent(match[1]) : undefined;
}

export interface IAuthRepository {
  findUserByEmail(email: string): Promise<any>;
  findUserById(userId: string): Promise<any>;
  findUserByRefreshTokenHash(hash: string): Promise<any>;
  findUserByVerificationTokenHash?(hash: string): Promise<any>;
  findUserByPasswordResetTokenHash?(hash: string): Promise<any>;
  createMerchant(data: any): Promise<any>;
  createUser(data: any): Promise<any>;
  updateUserRefreshToken(userId: string, tokenHash: string | null): Promise<void>;
  updateUserFields?(userId: string, updates: any): Promise<void>;
  findMerchantById(merchantId: string): Promise<any>;
}

export class MongoAuthRepository implements IAuthRepository {
  async findUserByEmail(email: string) {
    return UserModel.findOne({ email: email.toLowerCase().trim() }).lean();
  }

  async findUserById(userId: string) {
    return findUserByIdDefensive(userId);
  }

  async findUserByRefreshTokenHash(hash: string) {
    return UserModel.findOne({ refreshTokenHash: hash }).lean();
  }

  async findUserByVerificationTokenHash(hash: string) {
    return UserModel.findOne({ emailVerificationTokenHash: hash }).lean();
  }

  async findUserByPasswordResetTokenHash(hash: string) {
    return UserModel.findOne({ passwordResetTokenHash: hash }).lean();
  }

  async createMerchant(data: any) {
    return MerchantModel.create(data);
  }

  async createUser(data: any) {
    return UserModel.create(data);
  }

  async updateUserRefreshToken(userId: string, tokenHash: string | null) {
    try {
      await UserModel.findByIdAndUpdate(userId, { refreshTokenHash: tokenHash });
    } catch {}
    await UserModel.updateOne({ _id: userId as any }, { refreshTokenHash: tokenHash });
  }

  async updateUserFields(userId: string, updates: any) {
    await UserModel.updateOne({ _id: userId as any }, { $set: updates });
  }

  async findMerchantById(merchantId: string) {
    return findMerchantByIdDefensive(merchantId);
  }
}

export class AuthService {
  constructor(private repo: IAuthRepository) {}

  async register(input: any): Promise<AuthResponse> {
    const validated = RegisterInputSchema.parse(input);
    const email = validated.email.toLowerCase().trim();

    // Prevent duplicate user or merchant registration
    const existingUser = await this.repo.findUserByEmail(email);
    if (existingUser) {
      const err: any = new Error('An account with this email address already exists');
      err.code = 'EMAIL_ALREADY_EXISTS';
      err.statusCode = 409;
      throw err;
    }

    const hasUpi = Boolean(validated.upiVpa && validated.upiVpa.trim());
    // Create Merchant (Live activation starts NOT_READY; Sandbox is immediately available)
    const merchant = await this.repo.createMerchant({
      name: validated.merchantName.trim(),
      email,
      upiConfig: {
        vpa: hasUpi ? validated.upiVpa!.trim() : undefined,
        businessName: validated.merchantName.trim(),
        isAcceptingPayments: hasUpi
      },
      liveActivation: {
        status: 'NOT_READY'
      },
      status: 'ACTIVE'
    });

    // Generate single-use email verification token (stored hashed only)
    const rawVerificationToken = crypto.randomBytes(32).toString('hex');
    const emailVerificationTokenHash = hashOneTimeToken(rawVerificationToken);
    const emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // Hash password asynchronously & create User
    const passwordHash = await security.hashPassword(validated.password);
    const user = await this.repo.createUser({
      email,
      passwordHash,
      merchantId: merchant._id,
      role: 'MERCHANT_ADMIN',
      status: 'ACTIVE',
      emailVerified: false,
      emailVerificationTokenHash,
      emailVerificationExpiresAt
    });

    // Generate tokens
    const accessToken = security.generateAccessToken({
      userId: user._id.toString(),
      merchantId: merchant._id.toString(),
      role: user.role
    });

    const { token: refreshToken, hash: refreshHash } = security.generateRefreshToken();
    await this.repo.updateUserRefreshToken(user._id.toString(), refreshHash);

    // Best-effort verification email delivery (no-op if SMTP is not configured; never logs token)
    if (mailerService.isConfigured()) {
      const msg = buildVerificationEmail({
        to: email,
        merchantName: validated.merchantName.trim(),
        token: rawVerificationToken,
        dashboardUrl: config.MERCHANT_DASHBOARD_URL || config.FRONTEND_URL
      });
      await mailerService.sendMail({ to: email, ...msg }).catch(() => {});
    }

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        merchantId: merchant._id.toString(),
        role: user.role,
        emailVerified: false
      } as any,
      merchant: {
        id: merchant._id.toString(),
        name: merchant.name,
        email: merchant.email,
        upiConfig: {
          vpa: merchant.upiConfig?.vpa || '',
          businessName: merchant.upiConfig?.businessName || merchant.name,
          mcc: merchant.upiConfig?.mcc,
          isAcceptingPayments: merchant.upiConfig?.isAcceptingPayments ?? false
        }
      },
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: 900 // 15 mins
      }
    };
  }

  async login(input: any): Promise<AuthResponse> {
    const validated = LoginInputSchema.parse(input);
    const email = validated.email.toLowerCase().trim();

    const user = await this.repo.findUserByEmail(email);
    if (!user) {
      const err: any = new Error('Invalid email or password');
      err.code = 'INVALID_CREDENTIALS';
      err.statusCode = 401;
      throw err;
    }

    const isValidPassword = await security.verifyPassword(validated.password, user.passwordHash);
    if (!isValidPassword) {
      const err: any = new Error('Invalid email or password');
      err.code = 'INVALID_CREDENTIALS';
      err.statusCode = 401;
      throw err;
    }

    if (user.status !== 'ACTIVE') {
      const err: any = new Error('Account is suspended or inactive');
      err.code = 'ACCOUNT_INACTIVE';
      err.statusCode = 403;
      throw err;
    }

    const merchant = await this.repo.findMerchantById(user.merchantId.toString());
    if (!merchant) {
      const err: any = new Error('Merchant profile not found');
      err.code = 'MERCHANT_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    if (merchant.status === 'SUSPENDED') {
      const err: any = new Error('Merchant profile is suspended');
      err.code = 'MERCHANT_SUSPENDED';
      err.statusCode = 403;
      throw err;
    }

    const accessToken = security.generateAccessToken({
      userId: user._id.toString(),
      merchantId: merchant._id.toString(),
      role: user.role
    });

    const { token: refreshToken, hash: refreshHash } = security.generateRefreshToken();
    await this.repo.updateUserRefreshToken(user._id.toString(), refreshHash);

    return {
      user: {
        id: user._id.toString(),
        email: user.email,
        merchantId: merchant._id.toString(),
        role: user.role,
        emailVerified: Boolean(user.emailVerified)
      } as any,
      merchant: {
        id: merchant._id.toString(),
        name: merchant.name,
        email: merchant.email,
        upiConfig: {
          vpa: merchant.upiConfig?.vpa || '',
          businessName: merchant.upiConfig?.businessName || merchant.name,
          mcc: merchant.upiConfig?.mcc,
          isAcceptingPayments: merchant.upiConfig?.isAcceptingPayments ?? false
        }
      },
      tokens: {
        accessToken,
        refreshToken,
        expiresIn: 900
      }
    };
  }

  async refreshTokens(refreshToken: string) {
    const hash = security.hashRefreshToken(refreshToken);
    const user = await this.repo.findUserByRefreshTokenHash(hash);
    if (!user || user.status !== 'ACTIVE') {
      const err: any = new Error('Invalid or revoked refresh token');
      err.code = 'INVALID_REFRESH_TOKEN';
      err.statusCode = 401;
      throw err;
    }

    const merchant = await this.repo.findMerchantById(user.merchantId.toString());
    if (!merchant) {
      const err: any = new Error('Merchant profile not found');
      err.code = 'MERCHANT_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    if (merchant.status === 'SUSPENDED') {
      const err: any = new Error('Merchant profile is suspended');
      err.code = 'MERCHANT_SUSPENDED';
      err.statusCode = 403;
      throw err;
    }

    const newAccessToken = security.generateAccessToken({
      userId: user._id.toString(),
      merchantId: merchant._id.toString(),
      role: user.role
    });

    // Token rotation
    const { token: newRefreshToken, hash: newRefreshHash } = security.generateRefreshToken();
    await this.repo.updateUserRefreshToken(user._id.toString(), newRefreshHash);

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: 900
    };
  }

  async logout(userId: string) {
    await this.repo.updateUserRefreshToken(userId, null);
  }

  async verifyEmail(rawToken: string): Promise<{ verified: boolean; email: string }> {
    const validated = VerifyEmailSchema.parse({ token: rawToken });
    const hash = hashOneTimeToken(validated.token);
    const user = this.repo.findUserByVerificationTokenHash
      ? await this.repo.findUserByVerificationTokenHash(hash)
      : null;

    if (!user) {
      const err: any = new Error('Invalid or already used email verification token');
      err.code = 'INVALID_VERIFICATION_TOKEN';
      err.statusCode = 400;
      throw err;
    }

    if (user.emailVerificationExpiresAt && new Date(user.emailVerificationExpiresAt) < new Date()) {
      const err: any = new Error('Email verification token has expired. Request a new verification link.');
      err.code = 'VERIFICATION_TOKEN_EXPIRED';
      err.statusCode = 400;
      throw err;
    }

    if (this.repo.updateUserFields) {
      await this.repo.updateUserFields(user._id.toString(), {
        emailVerified: true,
        emailVerifiedAt: new Date(),
        emailVerificationTokenHash: null,
        emailVerificationExpiresAt: null
      });
    }

    await AuditLogModel.create({
      merchantId: user.merchantId,
      userId: user._id,
      action: 'EMAIL_VERIFIED',
      resource: 'users',
      resourceId: user._id.toString()
    }).catch(() => {});

    return { verified: true, email: user.email };
  }

  async resendVerification(emailInput: string): Promise<{ sent: boolean; deliveryConfigured: boolean; message: string; devToken?: string }> {
    const normalized = String(emailInput || '').toLowerCase().trim();
    const user = normalized ? await this.repo.findUserByEmail(normalized) : null;

    const genericMessage = 'If an unverified account matches this email, a verification token has been prepared.';
    if (!user || user.emailVerified === true || user.status === 'SUSPENDED') {
      return { sent: false, deliveryConfigured: false, message: genericMessage };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const hash = hashOneTimeToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    if (this.repo.updateUserFields) {
      await this.repo.updateUserFields(user._id.toString(), {
        emailVerificationTokenHash: hash,
        emailVerificationExpiresAt: expiresAt
      });
    }

    let sendRes: { sent: boolean; configured: boolean; reason?: string } = { sent: false, configured: false, reason: 'SMTP not configured' };
    if (mailerService.isConfigured()) {
      const msg = buildVerificationEmail({
        to: user.email,
        merchantName: user.email,
        token: rawToken,
        dashboardUrl: config.MERCHANT_DASHBOARD_URL || config.FRONTEND_URL
      });
      sendRes = await mailerService.sendMail({ to: user.email, ...msg });
    }

    return {
      sent: sendRes.sent,
      deliveryConfigured: sendRes.configured,
      message: sendRes.sent
        ? genericMessage
        : sendRes.configured
          ? 'Unable to deliver verification email right now. Please try again later.'
          : 'Outbound SMTP email delivery is not configured on this environment.',
      ...(config.NODE_ENV !== 'production' ? { devToken: rawToken } : {})
    };
  }

  async requestPasswordReset(rawEmail: string): Promise<{ accepted: boolean; deliveryConfigured: boolean; message: string; devToken?: string }> {
    const validated = ForgotPasswordSchema.parse({ email: rawEmail });
    const email = validated.email.toLowerCase().trim();
    const user = await this.repo.findUserByEmail(email);

    const genericMessage = 'If an account with that email exists, password recovery instructions have been prepared.';
    if (!user || user.status === 'SUSPENDED') {
      return { accepted: true, deliveryConfigured: false, message: genericMessage };
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const hash = hashOneTimeToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    if (this.repo.updateUserFields) {
      await this.repo.updateUserFields(user._id.toString(), {
        passwordResetTokenHash: hash,
        passwordResetExpiresAt: expiresAt
      });
    }

    await AuditLogModel.create({
      merchantId: user.merchantId,
      userId: user._id,
      action: 'PASSWORD_RESET_REQUESTED',
      resource: 'users',
      resourceId: user._id.toString()
    }).catch(() => {});

    let deliveryConfigured = false;
    if (mailerService.isConfigured()) {
      deliveryConfigured = true;
      const msg = buildPasswordResetEmail({
        to: user.email,
        token: rawToken,
        dashboardUrl: config.MERCHANT_DASHBOARD_URL || config.FRONTEND_URL
      });
      await mailerService.sendMail({ to: user.email, ...msg }).catch(() => {});
    }

    return {
      accepted: true,
      deliveryConfigured,
      message: genericMessage,
      ...(config.NODE_ENV !== 'production' ? { devToken: rawToken } : {})
    };
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<{ reset: boolean }> {
    const validated = ResetPasswordSchema.parse({ token: rawToken, newPassword });
    const hash = hashOneTimeToken(validated.token);
    const user = this.repo.findUserByPasswordResetTokenHash
      ? await this.repo.findUserByPasswordResetTokenHash(hash)
      : null;

    if (!user) {
      const err: any = new Error('Invalid or already used password reset token');
      err.code = 'INVALID_RESET_TOKEN';
      err.statusCode = 400;
      throw err;
    }

    if (user.passwordResetExpiresAt && new Date(user.passwordResetExpiresAt) < new Date()) {
      const err: any = new Error('Password reset token has expired');
      err.code = 'RESET_TOKEN_EXPIRED';
      err.statusCode = 400;
      throw err;
    }

    const newPasswordHash = await security.hashPassword(validated.newPassword);
    if (this.repo.updateUserFields) {
      await this.repo.updateUserFields(user._id.toString(), {
        passwordHash: newPasswordHash,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        refreshTokenHash: null
      });
    }

    await AuditLogModel.create({
      merchantId: user.merchantId,
      userId: user._id,
      action: 'PASSWORD_RESET_COMPLETED',
      resource: 'users',
      resourceId: user._id.toString()
    }).catch(() => {});

    return { reset: true };
  }
}

const authRepo = new MongoAuthRepository();
export const authService = new AuthService(authRepo);

const router = Router();

const REFRESH_COOKIE_NAME = 'nexvrapay_refresh_token';
const LEGACY_REFRESH_COOKIE_NAME = 'rgs_refresh_token';
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 3600 * 1000; // 7 days

router.post('/register', authRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const result = await authService.register(req.body);

    // Set secure httpOnly cookie for web clients
    res.cookie(REFRESH_COOKIE_NAME, result.tokens.refreshToken, {
      httpOnly: true,
      secure: config.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: REFRESH_COOKIE_MAX_AGE_MS
    });

    const response: ApiResponse<AuthResponse> = {
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    };
    res.status(201).json(response);
  } catch (err) {
    next(err);
  }
});

router.post('/login', authRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const result = await authService.login(req.body);

    // Set secure httpOnly cookie for web clients
    res.cookie(REFRESH_COOKIE_NAME, result.tokens.refreshToken, {
      httpOnly: true,
      secure: config.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: REFRESH_COOKIE_MAX_AGE_MS
    });

    const response: ApiResponse<AuthResponse> = {
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    };
    res.json(response);
  } catch (err) {
    next(err);
  }
});

const handleTokenRefresh = async (req: Request, res: Response, next: any) => {
  try {
    // Read from body (validated via RefreshTokenSchema) or secure httpOnly cookie (with legacy fallback)
    let token = extractCookie(req, REFRESH_COOKIE_NAME) || extractCookie(req, LEGACY_REFRESH_COOKIE_NAME);
    if (req.body && typeof req.body === 'object' && req.body.refreshToken) {
      const parsed = RefreshTokenSchema.safeParse(req.body);
      if (parsed.success) {
        token = parsed.data.refreshToken;
      }
    }

    if (!token || typeof token !== 'string') {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHENTICATED', message: 'No active session or refresh token provided' },
        meta: { timestamp: new Date().toISOString() }
      });
      return;
    }

    try {
      const result = await authService.refreshTokens(token);

      // Rotate the cookie
      res.cookie(REFRESH_COOKIE_NAME, result.refreshToken, {
        httpOnly: true,
        secure: config.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/',
        maxAge: REFRESH_COOKIE_MAX_AGE_MS
      });

      const response: ApiResponse = {
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() }
      };
      res.json(response);
    } catch (authErr: any) {
      // Clear invalid/expired cookie so browser doesn't keep sending bad tokens
      res.clearCookie(REFRESH_COOKIE_NAME, {
        httpOnly: true,
        secure: config.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/'
      });
      res.status(authErr.statusCode || 401).json({
        success: false,
        error: {
          code: authErr.code || 'INVALID_REFRESH_TOKEN',
          message: authErr.message || 'Session expired or invalid. Please sign in again.'
        },
        meta: { timestamp: new Date().toISOString() }
      });
    }
  } catch (err) {
    next(err);
  }
};

router.post('/refresh', handleTokenRefresh);
router.get('/refresh', handleTokenRefresh);

router.post('/logout', async (req: Request, res: Response, next) => {
  try {
    let userId: string | undefined;

    // 1. Try Bearer token if provided
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const payload = security.verifyAccessToken(authHeader.substring(7).trim());
        userId = payload.userId;
      } catch {
        // Expired or invalid access token - continue to cookie/body revocation
      }
    }

    // 2. Try refresh token from cookie or body if userId not yet found
    if (!userId) {
      let refreshToken = extractCookie(req, REFRESH_COOKIE_NAME) || extractCookie(req, LEGACY_REFRESH_COOKIE_NAME);
      if (!refreshToken && req.body && typeof req.body.refreshToken === 'string') {
        refreshToken = req.body.refreshToken;
      }
      if (refreshToken) {
        const hash = security.hashRefreshToken(refreshToken);
        const user = await authRepo.findUserByRefreshTokenHash(hash);
        if (user) {
          userId = (user as any)._id?.toString() || (user as any).id;
        }
      }
    }

    // 3. Revoke active refresh token in database if user resolved
    if (userId) {
      await authService.logout(userId);
    }

    // 4. Always clear secure httpOnly cookies (current and legacy)
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: config.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/'
    });
    res.clearCookie(LEGACY_REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: config.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/'
    });

    const response: ApiResponse = {
      success: true,
      data: { message: 'Logged out successfully' },
      meta: { timestamp: new Date().toISOString() }
    };
    res.json(response);
  } catch (err) {
    next(err);
  }
});

router.post('/verify-email', authRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const result = await authService.verifyEmail(req.body?.token);
    res.json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    } satisfies ApiResponse);
  } catch (err) {
    next(err);
  }
});

router.post('/resend-verification', authRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const result = await authService.resendVerification(req.body?.email);
    res.json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    } satisfies ApiResponse);
  } catch (err) {
    next(err);
  }
});

router.post('/forgot-password', authRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const result = await authService.requestPasswordReset(req.body?.email);
    res.json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    } satisfies ApiResponse);
  } catch (err) {
    next(err);
  }
});

router.post('/reset-password', authRateLimiter, async (req: Request, res: Response, next) => {
  try {
    const result = await authService.resetPassword(req.body?.token, req.body?.newPassword);
    res.json({
      success: true,
      data: result,
      meta: { timestamp: new Date().toISOString() }
    } satisfies ApiResponse);
  } catch (err) {
    next(err);
  }
});

export const authRouter = router;
