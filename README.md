# ad-lab

Ad Lab is a static spend and creative tracker. Open `index.html` (GitHub Pages loads `./data.json` on startup).

## Recurring spend

On **Spend**, add or edit a charge and tick **Recurring**. Choose weekly, monthly (the default), or yearly. Spend stays one-time unless you turn that on.

Each due date adds a normal spend row with the same description, card, amount, and platform. Future dates are not counted. If the app was closed, opening it catches up every missed date through today, once each.

If you turn an older charge into a recurring one, missed past dates are **not** added unless you choose **Also add missed charges from past dates**. The default is **Start from the next upcoming date**.

The Spend page lists recurring charges with amount, frequency, next charge date, and the monthly total. You can edit, stop, or resume each one. Stopping keeps past charges. Editing the amount changes future charges only. Recurring rows in the spend list are marked **Recurring**. Deleting one generated occurrence keeps that date deleted.

The Both / TikTok / Meta toggle filters recurring charges the same way it filters the rest of spend.

### `data.json` shape for assistants

Keep existing records as they are. Add these collections when you create recurring spend. Dates on rules and skips must be `YYYY-MM-DD` so the year is unambiguous. Spend rows can still use the short `M/D` date.

```json
{
  "recurring": [
    {
      "id": "rec-apify",
      "what": "APIFY",
      "card": "0507",
      "amount": 20.69,
      "notes": "",
      "platform": "TikTok",
      "frequency": "monthly",
      "start": "2026-12-16",
      "billFrom": "2027-01-16",
      "anchorDay": 16,
      "anchorMonth": 12,
      "status": "active",
      "catchUpPast": false,
      "originSpendId": "s56poul",
      "covered": []
    }
  ],
  "recurringSkips": [
    { "id": "rec-apify|2027-02-16", "ruleId": "rec-apify", "date": "2027-02-16" }
  ]
}
```

Field notes:

- `frequency`: `weekly`, `monthly`, or `yearly`.
- `start`: first scheduled date.
- `billFrom`: first date the app may auto-add. Use the next upcoming date when converting an old charge and you do not want backfill. Use `start` when catch-up of past dates is intended.
- `status`: `active` or `stopped`.
- `originSpendId`: the existing spend row that started the rule, if any.
- `covered`: scheduled dates already logged by a matching charge, so they are not added again.
- `recurringSkips`: dates the owner deleted. Do not recreate those charges.

A generated occurrence uses a stable id and extra fields:

```json
{
  "id": "r-rec-apify-2027-01-16",
  "date": "1/16",
  "what": "APIFY",
  "card": "0507",
  "amount": 20.69,
  "notes": "",
  "source": "Recurring",
  "platform": "TikTok",
  "recurringId": "rec-apify",
  "recurringDate": "2027-01-16"
}
```

Occurrence id format: `r-{ruleId}-{YYYY-MM-DD}`.

Before logging a receipt, treat the charge as already covered when any of these is true:

1. A spend row already has that occurrence id, or the same `recurringId` + `recurringDate`.
2. `recurringSkips` contains `{ruleId}|{YYYY-MM-DD}` for that date.
3. The rule’s `covered` list already includes that date.
4. A spend row already exists with the same platform, the same `what` (ignoring case and extra spaces), the same amount, and a date within 3 days (2 days for weekly).

If a receipt matches an active rule, either skip logging it or log it with `recurringId` and `recurringDate` set. Do not add a second row for the same rule and date.
