# Password recovery over SMS

The default deployment leaves SMS disabled. Configure the following environment
variables on the backend after obtaining an SMS-enabled Messaging Service.

- `MAYDAY_SMS_TWILIO_ENABLED=true`
- `MAYDAY_SMS_TWILIO_ACCOUNT_SID`
- `MAYDAY_SMS_TWILIO_AUTH_TOKEN`
- `MAYDAY_SMS_TWILIO_MESSAGING_SERVICE`

The sender must support the intended Vietnamese recipients. The application
converts Vietnamese domestic numbers to `+84` and uses the existing single-use
OTP service. Synthetic accounts with a `000` phone cannot receive SMS.
