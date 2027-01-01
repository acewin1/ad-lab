# ad-lab

Ad Lab is a static spend and creative tracker, and the home for the Meta ad pipeline. Open `index.html` (GitHub Pages loads `./data.json` on startup).

Live site: https://acewin1.github.io/ad-lab/

Edits save in this browser first. To save everywhere, the owner enters the Ad Lab passcode for that visit. The browser sends the change to the `ad-lab-save` helper, which commits `data.json`. The passcode is not stored on the computer or phone, and no GitHub key is kept in the browser. Hermes agents still read and write `data.json` with their own GitHub token. Nothing in this app launches ads or spends money.

## Save helper

The Cloudflare Worker `ad-lab-save` lives at `https://ad-lab-save.acewinlol01.workers.dev`. It accepts `POST /check-passcode` and `POST /save`. The GitHub token and passcode are Worker secrets, not files in this repo. The live site writes to `main`. The branch preview writes only to `cursor/unsynced-banner-passcode-d44a`. Opening the app merges GitHub `data.json` with records already on the device and never drops the local-only ones.

## Recurring spend

On **Spend**, tick **Recurring** on a charge in the Every charge list, or add or edit a charge and tick **Recurring**. Choose weekly, monthly (the default), or yearly. Spend stays one-time unless you turn that on. Unticking a subscription asks before stopping it, and past charges stay.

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

## Ad pipeline collections

These collections sit next to the existing ones. Do not rename or replace `creatives` (that is the TikTok creative library). Finished Meta work goes in `creativeAssets`.

Every pipeline record needs a stable `id`. Library IDs are **strings**, never numbers.

| Collection | Who writes | Unique by |
|---|---|---|
| `winners` | Ad Finder | `library_id` (string) |
| `breakdowns` | Ideator | `id`, one per winner |
| `playbook` | Ideator | `id` |
| `briefs` | Ideator creates; owner approves or rejects | `id` |
| `creativeAssets` | Static Image | `id` |
| `unmatchedSavedFiles` | Ad Finder | `id` |
| `ads` (Meta launches) | Housekeeper | `id` |
| `spend` | Housekeeper | existing spend rules |

Phase 2: match Glitchy results by **ad name**. On a launched Meta ad, keep `ad_name` filled. On a finished creative, keep `ad_name` filled with the same name. Do not invent Glitchy result rows yet. Housekeeper should not send ad account, Facebook Page, campaign name, objective, or daily budget.

### Winner

```json
{
  "id": "w-1966725048070912",
  "library_id": "1966725048070912",
  "advertiser": "Ashley Brooks",
  "offer_group": "Grocery Sweepstakes",
  "status": "Active",
  "dates": "Started running on Dec 19, 2026",
  "ad_copy": "Paper towels, cereal, bananas…",
  "search_keywords": "free groceries sweepstakes",
  "library_url": "https://www.facebook.com/ads/library/?id=1966725048070912",
  "saved_file_url": "https://drive.google.com/file/d/FILE_ID/view",
  "saved_file_type": "video/mp4",
  "saved_file_name": "Ashley_Brooks_1966725048070912.mp4",
  "saved_file_folder": "Vids",
  "found_at": "2027-01-01",
  "source": "Ad Finder",
  "platform": "Meta"
}
```

If there is no Drive file yet, set `saved_file_url`, `saved_file_type`, and `saved_file_name` to `""`. The Winners tab then shows **no saved copy yet**.

### Breakdown

```json
{
  "id": "bd-1966725048070912",
  "winner_id": "w-1966725048070912",
  "library_id": "1966725048070912",
  "hook": "Grocery haul on the counter, then the sweepstakes.",
  "script_structure": "Show the haul, name the prize, free-to-enter close.",
  "character": "Everyday shopper talking to camera.",
  "format": "Short video",
  "ad_copy_structure": "Visual list, prize, rules, CTA.",
  "why_it_works": "The haul makes the $500 prize feel concrete.",
  "analyzed_at": "2027-01-01",
  "analyzed_by": "Ideator"
}
```

### Playbook pattern

```json
{
  "id": "pb-grocery-haul-hook",
  "title": "Grocery haul then prize",
  "pattern": "Open on a full counter, then offer a free $500 grocery card.",
  "winner_ids": ["w-1966725048070912", "w-1513106357428102"],
  "season_tags": ["winter"],
  "month_tags": ["December"],
  "notes": ""
}
```

### Brief

New briefs are always `"status": "pending"`. Agents must never set `approved`.

```json
{
  "id": "br-example-1",
  "winner_id": "w-1966725048070912",
  "library_id": "1966725048070912",
  "title": "Same haul, new first line",
  "what_stays": "Grocery haul visual and $500 prize.",
  "what_changes": "Open with the receipt total instead of the product list.",
  "proposed_model": "static image",
  "estimated_cost": 4.5,
  "status": "pending",
  "note": "",
  "created_at": "2027-01-01T00:00:00.000Z",
  "source": "Ideator"
}
```

### Finished creative (`creativeAssets`)

```json
{
  "id": "ca-example-1",
  "brief_id": "br-example-1",
  "winner_id": "w-1966725048070912",
  "file_url": "https://drive.google.com/file/d/FILE_ID/view",
  "file_name": "haul-receipt-v1.jpg",
  "format": "Single image",
  "model": "static image",
  "cost": 4.5,
  "producing_agent": "Static Image",
  "ad_name": "haul-receipt-v1",
  "created_at": "2027-01-01T00:00:00.000Z"
}
```

### Meta launched ad (in `ads`)

TikTok ads keep their old fields. A Meta launch uses `platform: "Meta"` plus the fields below. Logging a launch does not publish the ad.

Allowed `format` values: `Single image`, `Video`, `Carousel`.

Allowed `cta` values: `Learn more`, `Sign up`, `Get offer`, `Apply now`, `Shop now`, `Download`, `Get quote`, `Subscribe`, `Contact us`, `Book now`, `Order now`, `Watch more`, `Send message`, `No button`. Default is `Learn more`.

If an older row has free-text format or CTA, keep the original in `format_original` or `cta_original` and store the closest allowed value in `format` or `cta`.

```json
{
  "id": "m-example-meta-1",
  "platform": "Meta",
  "date": "1/1",
  "launch_date": "2027-01-01",
  "adset_name": "US 25-54",
  "ad_name": "haul-receipt-v1",
  "format": "Single image",
  "media_url": "https://drive.google.com/file/d/FILE_ID/view",
  "primary_texts": ["Your grocery total does not have to stay this high."],
  "headlines": ["$500 grocery card sweepstakes"],
  "description": "Free to enter. US 18+.",
  "cta": "Apply now",
  "destination_url": "https://example.com/offer",
  "display_link": "example.com",
  "placements": "Facebook Feed, Instagram Stories",
  "status": "Live",
  "brief_id": "br-example-1",
  "creative_asset_id": "ca-example-1",
  "campaign": "haul-receipt-v1",
  "hook": "Your grocery total does not have to stay this high.",
  "spend": null,
  "conversions": null,
  "revenue": null,
  "source": "Housekeeper"
}
```

## Shared rules for every Hermes agent

1. Read the latest `data.json` before writing.
2. Never delete records. Never rewrite unrelated collections.
3. Never launch ads, change budgets on Meta, or spend money.
4. Never put secrets, tokens, or passwords in the repo.
5. Check before adding. If the unique key already exists, update missing fields on that record instead of adding a second copy.
6. Briefs stay `pending` until the owner taps Approve or Reject in Ad Lab.

Plain-text guides an agent can fetch:

- Housekeeper: `guides/housekeeper.md`
- Ad Finder: `guides/ad-finder.md`
- Ideator: `guides/ideator.md`
- Static Image: `guides/static-image.md`

## Housekeeper

**May touch:** `spend`, `recurring`, `recurringSkips`, and Meta rows in `ads`.

**Must not touch:** `winners`, `breakdowns`, `playbook`, `briefs`, `creativeAssets`, TikTok ad rows (leave those exactly as they are).

**Spend:** follow the recurring-spend rules above. Same platform, same `what`, same amount, date within 3 days (2 for weekly) means the charge is already logged.

**Launched Meta ads:** before adding, look for an existing Meta ad with the same `ad_name`, or the same `id`. If it exists, update results on that row. Link `brief_id` and `creative_asset_id` when you know them. Keep `ad_name` filled. Phase 2 will match Glitchy results by ad name. Do not send `ad_account`, `facebook_page`, `campaign_name`, `objective`, or `daily_budget`. If an older row already has those values, leave them in place.

## Ad Finder

**May touch:** `winners`, `unmatchedSavedFiles`.

**Must not touch:** spend, ads, briefs, creatives, playbook.

**Cadence:** about every 3 days.

**De-dupe:** one winner per `library_id` string. If that Library ID is already in `winners`, do not add another row. You may fill a blank `saved_file_url` on the existing row.

**Saved copies:** Meta Library links die when an ad stops. Always try to store `saved_file_url`, `saved_file_type`, and `saved_file_name`. If the Drive filename has no Library ID, or the Library ID is not in `winners`, put the file in `unmatchedSavedFiles` instead of guessing.

**Check before adding:** search `winners` for the Library ID as a string. Search `unmatchedSavedFiles` for the same `file_name` or Drive URL.

## Ideator

**May touch:** `breakdowns`, `playbook`, `briefs`.

**Must not touch:** spend, launched ads, `creativeAssets`. Must not set a brief to `approved` or `rejected`.

**Breakdowns:** one per winner. If `bd-{library_id}` already exists, update that record instead of adding another.

**Playbook:** link `winner_ids` to real winner ids. Tag season and month when the pattern is seasonal.

**Briefs:** always create with `"status": "pending"`. Base each brief on one winner. Fill `what_stays`, `what_changes`, `proposed_model`, and `estimated_cost`.

**Check before adding:** look up the winner by Library ID; look up an existing breakdown, pattern, or pending brief for that winner.

## Static Image

**May touch:** `creativeAssets`.

**Must not touch:** briefs (do not approve them), spend, winners, launched ads.

**When to work:** only briefs whose `status` is `approved`. Skip pending and rejected briefs.

**Check before adding:** if a `creativeAssets` row already has the same `brief_id` and `file_url`, do not add another. Fill `ad_name` so results can be matched later.

**Never** mark a brief approved, and never launch the finished file as an ad. Housekeeper logs the launch after the owner runs it.
