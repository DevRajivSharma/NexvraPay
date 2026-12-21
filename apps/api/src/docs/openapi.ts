/**
 * Complete OpenAPI 3.0.3 Specification for NexvraPay API
 */
export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'NexvraPay Developer API',
    version: '1.0.0',
    description: `Production-oriented non-custodial UPI QR payment initiation, evidence-based verification and merchant management platform.

### Core Philosophy
- **Non-Custodial**: Money flows directly from the payer's UPI application (GPay, PhonePe, Paytm, BHIM) to the merchant's bank account via standard NPCI UPI rails. NexvraPay does not hold customer funds or maintain merchant wallets.
- **Dual-Source Evidence**: Payment \`SUCCESS\` signifies that both independent evidence channels (**Email bank alert** + **Android Companion in-device push notification**) have verified the same underlying bank transaction (UTR) and payment request.
- **Strict Tenant Isolation**: All resources are strictly scoped by \`merchantId\`. Cross-tenant access is forbidden.`,
    contact: {
      name: 'NexvraPay Developer Support',
      email: 'support@nexvrapay.online'
    }
  },
  servers: [
    {
      url: 'http://localhost:4000/api/v1',
      description: 'Local Development Server'
    },
    {
      url: 'https://api.nexvrapay.online/api/v1',
      description: 'Production API Rail'
    }
  ],
  tags: [
    { name: 'Authentication', description: 'Merchant registration, login, and JWT session refresh' },
    { name: 'Developer Keys', description: 'API Key generation, rotation, and revocation' },
    { name: 'Payments', description: 'Creation, queries, and status transitions for UPI payment requests' },
    { name: 'Payment Links', description: 'Reusable and single-use payment links (fixed and open amount)' },
    { name: 'Sandbox', description: 'Isolated SANDBOX evidence simulation (rgs_test_* credentials only)' },
    { name: 'Public Checkout', description: 'Customer checkout sessions and link payment initiation' },
    { name: 'Webhooks', description: 'HMAC-signed webhook endpoints, deliveries, and test dispatch' },
    { name: 'Reconciliation', description: 'Dispute management and exception resolution' },
    { name: 'Health', description: 'Service health and status monitoring' }
  ],
  components: {
    securitySchemes: {
      ApiKeyAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Key',
        description: 'Your public API Key ID (e.g. `rgs_live_...` or `rgs_test_...`)'
      },
      ApiSecretAuth: {
        type: 'apiKey',
        in: 'header',
        name: 'X-API-Secret',
        description: 'Your private API Key secret (e.g. `rgs_sec_live_...` or `rgs_sec_test_...`)'
      },
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Session access token acquired from `/auth/login`'
      }
    },
    schemas: {
      ApiResponse: {
        type: 'object',
        required: ['success'],
        properties: {
          success: { type: 'boolean', example: true },
          data: { type: 'object' },
          message: { type: 'string', example: 'Operation completed successfully' },
          meta: {
            type: 'object',
            properties: {
              timestamp: { type: 'string', format: 'date-time' },
              requestId: { type: 'string' }
            }
          }
        }
      },
      ErrorEnvelope: {
        type: 'object',
        required: ['success', 'error'],
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            required: ['code', 'message'],
            properties: {
              code: { type: 'string', example: 'VALIDATION_ERROR' },
              message: { type: 'string', example: 'Amount must be at least 100 paise (₹1.00)' },
              details: { type: 'object' }
            }
          },
          meta: {
            type: 'object',
            properties: {
              timestamp: { type: 'string', format: 'date-time' }
            }
          }
        }
      },
      PaymentStatus: {
        type: 'string',
        enum: ['PENDING', 'PARTIAL_SUCCESS', 'SUCCESS', 'REVIEW_REQUIRED', 'EXPIRED', 'RECONCILIATION_REQUIRED', 'CANCELLED'],
        description: `Lifecycle statuses:
- \`PENDING\`: QR generated, awaiting payer transfer.
- \`PARTIAL_SUCCESS\`: Exactly ONE evidence source (Email OR Android notification) matched.
- \`SUCCESS\`: BOTH independent Email AND Android Companion evidence verified the same bank transaction.
- \`REVIEW_REQUIRED\`: Conflicting data detected (amount mismatch or contradictory info).
- \`EXPIRED\`: 15-minute payment window elapsed without confirmation.
- \`RECONCILIATION_REQUIRED\`: Evidence arrived after expiration or requires manual intervention.`
      },
      CreatePaymentRequest: {
        type: 'object',
        required: ['amountPaise', 'orderId'],
        properties: {
          amountPaise: { type: 'integer', minimum: 1, example: 49900, description: 'Positive integer amount in paise (49900 = INR 499.00)' },
          orderId: { type: 'string', minLength: 1, maxLength: 128, example: 'ORDER_1001', description: 'Unique merchant order identifier per environment' },
          description: { type: 'string', maxLength: 256, example: 'Annual Web Hosting Subscription' },
          bankAccountId: { type: 'string', example: '674b0c7410f9b329c011e4f2', description: 'Optional specific collection bank account ObjectId (Production only)' },
          expiresInMinutes: { type: 'integer', minimum: 1, maximum: 60, default: 15, description: 'Expiry window in minutes (1–60)' },
          idempotencyKey: { type: 'string', minLength: 1, maxLength: 128, example: 'order_1001_attempt_1', description: 'Optional idempotency key for safe retries (trimmed, non-empty)' },
          customerEmail: { type: 'string', format: 'email' },
          customerPhone: { type: 'string', example: '+919876543210' }
        }
      },
      EnvironmentType: {
        type: 'string',
        enum: ['SANDBOX', 'PRODUCTION']
      },
      SandboxScenario: {
        type: 'string',
        enum: [
          'DUAL_SOURCE_SUCCESS',
          'EMAIL_ONLY',
          'ANDROID_ONLY',
          'CONFLICTING_EVIDENCE',
          'INCORRECT_AMOUNT',
          'INCORRECT_UTR',
          'DUPLICATE_EVIDENCE',
          'DUPLICATE_UTR',
          'DELAYED_EVIDENCE',
          'EXPIRE_PAYMENT',
          'LATE_EVIDENCE_AFTER_EXPIRY'
        ]
      },
      PaymentResponse: {
        type: 'object',
        required: ['id', 'merchantId', 'environment', 'orderId', 'amountPaise', 'amountRupees', 'currency', 'merchantVpa', 'merchantName', 'status', 'upiUri', 'qrDataUrl', 'checkoutReference', 'expiresAt', 'createdAt', 'updatedAt'],
        properties: {
          id: { type: 'string' },
          merchantId: { type: 'string' },
          environment: { type: 'string', enum: ['SANDBOX', 'PRODUCTION'] },
          orderId: { type: 'string' },
          amountPaise: { type: 'integer' },
          amountRupees: { type: 'number' },
          currency: { type: 'string', example: 'INR' },
          description: { type: 'string' },
          merchantVpa: { type: 'string' },
          merchantName: { type: 'string' },
          bankAccountId: { type: 'string', nullable: true },
          bankName: { type: 'string', nullable: true },
          accountSuffix: { type: 'string', nullable: true },
          idempotencyKey: { type: 'string' },
          status: { $ref: '#/components/schemas/PaymentStatus' },
          reviewReason: { type: 'string' },
          upiUri: { type: 'string', example: 'upi://pay?pa=merchant@yespop&pn=Merchant&am=500.00&tr=INV-001&cu=INR' },
          qrDataUrl: { type: 'string', example: 'data:image/png;base64,...' },
          checkoutReference: { type: 'string', example: 'chk_9f81a7b82c1e4d2a' },
          expiresAt: { type: 'string', format: 'date-time' },
          createdAt: { type: 'string', format: 'date-time' },
          updatedAt: { type: 'string', format: 'date-time' },
          evidenceSummary: {
            type: 'object',
            properties: {
              hasEmailEvidence: { type: 'boolean' },
              hasAndroidEvidence: { type: 'boolean' },
              emailEvidenceId: { type: 'string' },
              androidEvidenceId: { type: 'string' },
              utr: { type: 'string', example: '532412984712' },
              matchedAmountPaise: { type: 'integer' },
              verifiedAt: { type: 'string', format: 'date-time' }
            }
          }
        }
      },
      CreatePaymentLinkRequest: {
        type: 'object',
        required: ['title'],
        properties: {
          title: { type: 'string', minLength: 2, maxLength: 120, example: 'Freelance Design Retainer' },
          description: { type: 'string', maxLength: 500, example: 'Monthly digital design deliverables' },
          amountPaise: { type: 'integer', minimum: 100, nullable: true, example: 100000, description: 'Amount in paise. Leave null for customer-defined open amount.' },
          isReusable: { type: 'boolean', default: true, description: 'Allows multiple customer checkouts without reusing payment records' },
          expiresAt: { type: 'string', format: 'date-time', nullable: true },
          metadata: { type: 'object' }
        }
      },
      PaymentLinkResponse: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          linkReference: { type: 'string', example: 'plink_7a8b9c0d1e2f3a4b' },
          title: { type: 'string' },
          description: { type: 'string' },
          amountPaise: { type: 'integer', nullable: true },
          amountRupees: { type: 'number', nullable: true },
          isOpenAmount: { type: 'boolean', example: false },
          isReusable: { type: 'boolean', example: true },
          status: { type: 'string', enum: ['ACTIVE', 'INACTIVE', 'EXPIRED', 'REVOKED'] },
          paymentsCount: { type: 'integer', example: 4 },
          totalCollectedPaise: { type: 'integer', example: 400000 },
          totalCollectedRupees: { type: 'number', example: 4000.00 },
          checkoutUrl: { type: 'string', example: 'http://localhost:3002/?link=plink_7a8b9c0d1e2f3a4b' },
          expiresAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      CreateApiKeyRequest: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 100, example: 'Staging Integration Server' },
          environment: { type: 'string', enum: ['PRODUCTION', 'SANDBOX'], default: 'SANDBOX' },
          scopes: {
            type: 'array',
            items: { type: 'string' },
            example: ['payments:read', 'payments:write', 'links:read', 'links:write', 'webhooks:read', 'webhooks:write'],
            description: 'Permissions granted to this key. Use `*` for full account access.'
          }
        }
      },
      ApiKeyResponse: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          keyId: { type: 'string', example: 'rgs_test_84b7291a0c4f' },
          environment: { type: 'string', example: 'SANDBOX' },
          scopes: { type: 'array', items: { type: 'string' } },
          isActive: { type: 'boolean', example: true },
          lastUsedAt: { type: 'string', format: 'date-time', nullable: true },
          createdAt: { type: 'string', format: 'date-time' }
        }
      },
      CreateWebhookEndpointRequest: {
        type: 'object',
        required: ['url'],
        properties: {
          url: { type: 'string', format: 'uri', example: 'https://api.yourdomain.com/webhooks/rgs' },
          events: {
            type: 'array',
            items: { type: 'string' },
            example: ['payment.success', 'payment.partial_success', 'payment_link.paid'],
            description: 'Subscribed event types. Use `*` to subscribe to all events.'
          },
          description: { type: 'string', example: 'Order management ERP connector' },
          secret: { type: 'string', minLength: 8, maxLength: 128, description: 'Optional custom HMAC signing secret' }
        }
      },
      WebhookDeliveryResponse: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          endpointId: { type: 'string' },
          eventId: { type: 'string' },
          eventType: { type: 'string', example: 'payment.success' },
          statusCode: { type: 'integer', example: 200 },
          responseBody: { type: 'string', example: '{"received":true}' },
          errorMessage: { type: 'string', nullable: true },
          latencyMs: { type: 'integer', example: 142 },
          attempts: { type: 'integer', example: 1 },
          status: { type: 'string', enum: ['SUCCESS', 'FAILED', 'DEAD_LETTER'] },
          createdAt: { type: 'string', format: 'date-time' }
        }
      }
    }
  },
  security: [
    {
      ApiKeyAuth: [],
      ApiSecretAuth: []
    },
    {
      BearerAuth: []
    }
  ],
  paths: {
    '/payments': {
      post: {
        tags: ['Payments'],
        summary: 'Create dynamic UPI payment request',
        description: 'Generates an isolated payment request, complete with NPCI UPI intent URI and base64 QR code.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreatePaymentRequest' }
            }
          }
        },
        responses: {
          '201': {
            description: 'Payment request created successfully',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            payment: { $ref: '#/components/schemas/PaymentResponse' },
                            upiUri: { type: 'string' },
                            qrDataUrl: { type: 'string' },
                            checkoutUrl: { type: 'string' }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          },
          '400': { description: 'VALIDATION_ERROR for an invalid request (e.g. amountPaise is not a positive integer)', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
          '401': { description: 'Invalid or missing API key/secret', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
          '403': { description: 'Missing `payments:write` scope', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } }
        }
      },
      get: {
        tags: ['Payments'],
        summary: 'List payment requests',
        description: 'Returns payment DTOs for the authenticated merchant and environment. The items and payments arrays describe the same page.',
        parameters: [
          { name: 'status', in: 'query', schema: { $ref: '#/components/schemas/PaymentStatus' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50, maximum: 100 } },
          { name: 'skip', in: 'query', schema: { type: 'integer', default: 0 } }
        ],
        responses: {
          '200': {
            description: 'List of payments returned',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          required: ['items', 'payments', 'total', 'limit', 'skip'],
                          properties: {
                            items: { type: 'array', items: { $ref: '#/components/schemas/PaymentResponse' } },
                            payments: { type: 'array', items: { $ref: '#/components/schemas/PaymentResponse' } },
                            total: { type: 'integer' },
                            limit: { type: 'integer' },
                            skip: { type: 'integer' }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          },
          '403': { description: 'Missing `payments:read` scope or sandbox key temporarily disabled', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } }
        }
      }
    },
    '/payments/{id}': {
      get: {
        tags: ['Payments'],
        summary: 'Get payment details by ID',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': {
            description: 'Payment details returned',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            payment: { $ref: '#/components/schemas/PaymentResponse' }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          },
          '403': { description: 'Missing `payments:read` scope or sandbox key temporarily disabled', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
          '404': { description: 'Payment not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } }
        }
      }
    },
    '/payments/{id}/cancel': {
      post: {
        tags: ['Payments'],
        summary: 'Cancel a pending payment request',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': { description: 'Payment cancelled', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiResponse' } } } },
          '403': { description: 'Missing `payments:write` scope or environment mismatch', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
          '404': { description: 'Payment not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } }
        }
      }
    },
    '/sandbox/simulate': {
      post: {
        tags: ['Sandbox'],
        summary: 'Simulate payment evidence & state transitions (SANDBOX only)',
        description: 'Generates server-side synthetic evidence with SANDBOX_SIMULATION provenance and exercises the dual-source matching engine on a SANDBOX payment.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['scenario'],
                properties: {
                  paymentId: { type: 'string' },
                  checkoutReference: { type: 'string' },
                  scenario: {
                    type: 'string',
                    enum: [
                      'DUAL_SOURCE_SUCCESS',
                      'EMAIL_ONLY',
                      'ANDROID_ONLY',
                      'CONFLICTING_EVIDENCE',
                      'INCORRECT_AMOUNT',
                      'INCORRECT_UTR',
                      'DUPLICATE_EVIDENCE',
                      'DUPLICATE_UTR',
                      'DELAYED_EVIDENCE',
                      'EXPIRE_PAYMENT',
                      'LATE_EVIDENCE_AFTER_EXPIRY'
                    ]
                  }
                }
              }
            }
          }
        },
        responses: {
          '200': { description: 'Simulation executed', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiResponse' } } } },
          '403': { description: 'SANDBOX_ONLY_OPERATION or INSUFFICIENT_SCOPE', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
          '404': { description: 'Sandbox payment not found', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } }
        }
      }
    },
    '/payment-links': {
      post: {
        tags: ['Payment Links'],
        summary: 'Create payment link',
        description: 'Generates a reusable or single-use payment link supporting fixed or customer-defined open amounts.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreatePaymentLinkRequest' }
            }
          }
        },
        responses: {
          '201': {
            description: 'Payment link created',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            link: { $ref: '#/components/schemas/PaymentLinkResponse' }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      },
      get: {
        tags: ['Payment Links'],
        summary: 'List payment links',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['ACTIVE', 'INACTIVE', 'EXPIRED', 'REVOKED'] } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } },
          { name: 'skip', in: 'query', schema: { type: 'integer', default: 0 } }
        ],
        responses: {
          '200': {
            description: 'Payment links list returned',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            links: { type: 'array', items: { $ref: '#/components/schemas/PaymentLinkResponse' } },
                            total: { type: 'integer' }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      }
    },
    '/payment-links/{id}': {
      get: {
        tags: ['Payment Links'],
        summary: 'Get payment link details and history',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': {
            description: 'Payment link details and recent transactions',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            link: { $ref: '#/components/schemas/PaymentLinkResponse' },
                            recentPayments: { type: 'array', items: { type: 'object' } }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      }
    },
    '/payment-links/{id}/revoke': {
      post: {
        tags: ['Payment Links'],
        summary: 'Revoke active payment link',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': { description: 'Payment link revoked', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiResponse' } } } }
        }
      }
    },
    '/checkout/{reference}': {
      get: {
        tags: ['Public Checkout'],
        summary: 'Get public checkout session details',
        security: [], // Public endpoint
        parameters: [
          { name: 'reference', in: 'path', required: true, schema: { type: 'string', example: 'chk_9f81a7b82c1e4d2a' } }
        ],
        responses: {
          '200': { description: 'Public checkout session returned with QR code and status' }
        }
      }
    },
    '/checkout/link/{linkRef}': {
      get: {
        tags: ['Public Checkout'],
        summary: 'Get public payment link details',
        security: [], // Public endpoint
        parameters: [
          { name: 'linkRef', in: 'path', required: true, schema: { type: 'string', example: 'plink_7a8b9c0d1e2f3a4b' } }
        ],
        responses: {
          '200': { description: 'Public link details returned' }
        }
      }
    },
    '/checkout/link/{linkRef}/initiate': {
      post: {
        tags: ['Public Checkout'],
        summary: 'Initiate payment session from public link',
        security: [], // Public endpoint
        parameters: [
          { name: 'linkRef', in: 'path', required: true, schema: { type: 'string' } }
        ],
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  amountPaise: { type: 'integer', description: 'Required only if open-amount link' },
                  customerName: { type: 'string' },
                  customerPhone: { type: 'string' }
                }
              }
            }
          }
        },
        responses: {
          '201': { description: 'New isolated payment session initiated' }
        }
      }
    },
    '/developer/keys': {
      get: {
        tags: ['Developer Keys'],
        summary: 'List configured API keys',
        responses: {
          '200': {
            description: 'List of active API keys',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            keys: { type: 'array', items: { $ref: '#/components/schemas/ApiKeyResponse' } }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      },
      post: {
        tags: ['Developer Keys'],
        summary: 'Generate a new API key',
        description: 'Creates an API key and returns the raw secret. **The secret is revealed once and cannot be retrieved again.**',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateApiKeyRequest' }
            }
          }
        },
        responses: {
          '201': {
            description: 'Key created and raw secret returned once',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            apiKey: { $ref: '#/components/schemas/ApiKeyResponse' },
                            rawSecret: { type: 'string', example: 'rgs_sec_test_9fa7b2c418de...' },
                            warning: { type: 'string' }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      }
    },
    '/developer/keys/{id}/rotate': {
      post: {
        tags: ['Developer Keys'],
        summary: 'Rotate API key secret',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': { description: 'Key rotated with new secret generated' }
        }
      }
    },
    '/developer/keys/{id}': {
      delete: {
        tags: ['Developer Keys'],
        summary: 'Revoke an API key',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': { description: 'API key revoked' }
        }
      }
    },
    '/webhooks/endpoints': {
      get: {
        tags: ['Webhooks'],
        summary: 'List registered webhook endpoints',
        responses: {
          '200': { description: 'Registered webhook endpoints returned' }
        }
      },
      post: {
        tags: ['Webhooks'],
        summary: 'Register webhook endpoint',
        description: 'Registers an HTTPS destination URL with SSRF protection against private IP ranges and internal network domains.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CreateWebhookEndpointRequest' }
            }
          }
        },
        responses: {
          '201': { description: 'Webhook endpoint registered successfully' }
        }
      }
    },
    '/webhooks/endpoints/{id}': {
      delete: {
        tags: ['Webhooks'],
        summary: 'Delete webhook endpoint',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': { description: 'Webhook endpoint deleted' }
        }
      }
    },
    '/webhooks/endpoints/{id}/test': {
      post: {
        tags: ['Webhooks'],
        summary: 'Send immediate test ping event',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': { description: 'Ping response details including latency and status code' }
        }
      }
    },
    '/webhooks/deliveries': {
      get: {
        tags: ['Webhooks'],
        summary: 'List recent webhook delivery attempts',
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 50 } }
        ],
        responses: {
          '200': {
            description: 'Delivery logs returned',
            content: {
              'application/json': {
                schema: {
                  allOf: [
                    { $ref: '#/components/schemas/ApiResponse' },
                    {
                      properties: {
                        data: {
                          type: 'object',
                          properties: {
                            deliveries: { type: 'array', items: { $ref: '#/components/schemas/WebhookDeliveryResponse' } }
                          }
                        }
                      }
                    }
                  ]
                }
              }
            }
          }
        }
      }
    },
    '/webhooks/deliveries/{id}/retry': {
      post: {
        tags: ['Webhooks'],
        summary: 'Manually re-authorize webhook delivery',
        description: 'Allows an authenticated merchant to trigger immediate manual re-delivery of a failed or dead-letter webhook event.',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } }
        ],
        responses: {
          '200': { description: 'Manual retry executed and result returned' }
        }
      }
    },
    '/health': {
      get: {
        tags: ['Health'],
        summary: 'Service health check',
        security: [],
        responses: {
          '200': { description: 'System healthy' }
        }
      }
    }
  }
};
