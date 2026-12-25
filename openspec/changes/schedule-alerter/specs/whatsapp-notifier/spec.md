# WhatsApp Notifier Specification

## Purpose

Deliver schedule change alerts to Marcos via WhatsApp using CallMeBot API, with retry logic and fallback to alternative channels on persistent failure.

## Requirements

### Requirement: Send summary alert via CallMeBot

The system SHALL send a single WhatsApp text message per poll cycle containing a summary of all detected changes. The message MUST NOT include full diffs — only the change type and class identifier (student + date + time). The message SHALL be sent via HTTP GET to `api.callmebot.com/whatsapp`.

#### Scenario: Single change detected

- GIVEN the change set contains 1 added class: "Juan Pérez, 2026-09-05, 10:00, English"
- WHEN the notifier sends the alert
- THEN a WhatsApp message is delivered
- AND the message contains "New class" and "Juan Pérez" and "10:00"

#### Scenario: Multiple changes batched into one message

- GIVEN the change set contains 3 changes (2 added, 1 removed)
- WHEN the notifier sends the alert
- THEN exactly 1 WhatsApp message is sent (not 3)
- AND the message summarizes all 3 changes

#### Scenario: No changes detected

- GIVEN the change set is empty
- WHEN the poll cycle completes
- THEN no WhatsApp message is sent

### Requirement: Retry on transient failure

The system SHALL retry a failed WhatsApp send up to 2 times with 5-second delay between retries. The system SHALL classify HTTP 429 (rate limit) and 5xx errors as transient.

#### Scenario: Transient failure recovered

- GIVEN the first CallMeBot request returns HTTP 503
- WHEN the retry logic executes
- THEN the system waits 5 seconds and retries
- AND if the second attempt returns HTTP 200, the message is considered delivered

#### Scenario: All retries exhausted

- GIVEN all 3 attempts (initial + 2 retries) return non-200 responses
- WHEN retries are exhausted
- THEN the failure count is incremented
- AND the failure is logged

### Requirement: Fallback delivery after persistent failure

The system SHALL track consecutive WhatsApp delivery failures. After 3 consecutive failures, the system SHALL route alerts to the configured fallback channel.

| Fallback Channel | Delivery Method |
|-----------------|-----------------|
| `email` | Gmail SMTP (TLS, app password) |
| `telegram` | Telegram Bot API (`sendMessage`) |
| `none` | File log only |

#### Scenario: Email fallback triggered

- GIVEN `config.yaml` sets `fallbackChannel: email`
- AND 3 consecutive WhatsApp sends have failed
- WHEN the next change is detected
- THEN the system sends the alert via Gmail SMTP
- AND the email subject contains "Schedule Change Alert"
- AND the email body contains the change summary

#### Scenario: Telegram fallback triggered

- GIVEN `config.yaml` sets `fallbackChannel: telegram`
- AND 3 consecutive WhatsApp sends have failed
- WHEN the next change is detected
- THEN the system sends the alert via Telegram Bot API
- AND the message contains the change summary

#### Scenario: Fallback recovery resets counter

- GIVEN fallback channel delivered an alert
- WHEN the next poll cycle runs
- THEN the consecutive failure counter resets to 0

### Requirement: Message format

The system SHALL format alert messages using this template:

```
📅 Schedule Change Alert

[➕ Added] Student Name — Sep 5, 10:00
[➖ Removed] Student Name — Sep 7, 14:00
[✏️ Modified] Student Name — Sep 3, 09:00
```

#### Scenario: Message includes date and time

- GIVEN a change for "María García, 2026-09-06, 15:00, Spanish, Beginner"
- WHEN the message is formatted
- THEN it contains "María García", "Sep 6", and "15:00"
- AND it does NOT contain level or status fields
