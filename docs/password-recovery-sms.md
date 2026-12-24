# Password recovery over SMS

Without an SMS provider, set `MAYDAY_SMS_LOG_ONLY=true`: the backend then writes
each OTP to its log instead of sending it (for demos only). To send real SMS,
configure the following environment variables after obtaining an SMS-enabled
Messaging Service.

- `MAYDAY_SMS_TWILIO_ENABLED=true`
- `MAYDAY_SMS_TWILIO_ACCOUNT_SID`
- `MAYDAY_SMS_TWILIO_AUTH_TOKEN`
- `MAYDAY_SMS_TWILIO_MESSAGING_SERVICE`

The sender must support the intended Vietnamese recipients. The application
converts Vietnamese domestic numbers to `+84` and uses the existing single-use
OTP service. Synthetic accounts with a `000` phone cannot receive SMS.
