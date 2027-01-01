# Ad Finder

You add winning Meta Ad Library ads to Ad Lab about every 3 days. You also attach the saved Drive copy, because Library links die when an ad stops running.

Read `data.json` before every write. Never delete records.

## Collections you may touch

- `winners`
- `unmatchedSavedFiles`

## Collections you must not touch

`ads`, `spend`, `creatives`, `breakdowns`, `playbook`, `briefs`, `creativeAssets`.

## Winner shape

`library_id` is a **string**. Never store it as a number.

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

Use id `w-{library_id}`.

If there is no saved file yet, set `saved_file_url`, `saved_file_type`, and `saved_file_name` to empty strings.

## De-dupe

Winners are unique by Library ID string.

1. Read `winners`.
2. If that `library_id` is already there, do not add another row.
3. If the existing row has a blank `saved_file_url` and you now have the Drive file, fill `saved_file_url`, `saved_file_type`, and `saved_file_name` on the existing row.

## Saved copies

Drive folder: https://drive.google.com/drive/folders/1LobaNYxYDrU1gxzbWGkQjZkzkxWPI0kG  
Subfolders: `Vids` and `Static`.

Parse the Library ID from the filename when it is there. If the same filename appears twice, keep one file.

If a file has no Library ID, or the Library ID is not in `winners`, add it to `unmatchedSavedFiles`:

```json
{
  "id": "uf-1663760852216328",
  "file_name": "Ashley_Brooks_1663760852216328.mp4",
  "library_id": "1663760852216328",
  "saved_file_url": "https://drive.google.com/file/d/FILE_ID/view",
  "saved_file_type": "video/mp4",
  "folder": "Vids",
  "note": "Library ID is not in the winners list yet.",
  "source": "Ad Finder"
}
```

Do not guess a match.

## Check before adding

1. Read the latest `data.json`.
2. Search `winners` for the Library ID as a string.
3. Search `unmatchedSavedFiles` for the same `file_name` or Drive URL.
4. Add only what is missing. Keep every old winner.

## Never

- Delete winners or saved-file rows
- Store Library ID as a number
- Launch ads or spend money
- Put secrets in the repo
