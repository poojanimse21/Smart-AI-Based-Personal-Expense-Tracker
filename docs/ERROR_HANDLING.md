# Error Handling Standard

All backend errors are routed through centralized `AppError` classes and the Express error middleware (`server/middleware/errorHandler.ts`).

## Response Shape

```json
{
  "success": false,
  "error": "Validation failed",
  "message": "Validation failed",
  "code": "VALIDATION_ERROR",
  "errors": [
    { "field": "amount", "message": "Amount must be between ₹1 and ₹10,00,00,000." }
  ]
}
```

- Both `error` and `message` are included so the existing frontend (`src/lib/api.ts` checking `errBody?.error`) and standard API consumers work seamlessly.
- `errors` is included when field-level validation issues exist.
- Stack traces and SQLite error internals are **never** returned in HTTP responses.

## Standard Error Codes & HTTP Statuses

| Status | Code | Usage |
|---|---|---|
| `400` | `BAD_REQUEST` / `VALIDATION_ERROR` | Malformed input, invalid dates, bounds failures |
| `401` | `UNAUTHORIZED` | Missing/expired/invalid bearer token or invalid credentials |
| `403` | `FORBIDDEN` | Suspended account or insufficient role permissions |
| `404` | `NOT_FOUND` | Missing resource or foreign-tenant object ID (anti-enumeration) |
| `409` | `CONFLICT` | Duplicate email, already-posted recurring due date, admin already bootstrapped |
| `429` | `RATE_LIMITED` | Too many auth/admin attempts |
| `500` | `INTERNAL_ERROR` | Unexpected unhandled server error (logged internally, generic client message) |
