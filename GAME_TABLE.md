# Call4Food Game Table

## Activate before publishing the website

1. Open the existing billing archive reader in [Google Apps Script](https://script.google.com/home). Match its web app deployment URL to `archiveUrl` in `data/billing-config.json`. The separate billing sheet importer does not serve this URL.
2. Save a copy of the current reader. Replace its reader code with the complete contents of `scripts/billing-sheet-reader.gs`. Keep a single doPost and doGet in the project. The file includes the existing history functions.
3. As the deployment owner, run `installGameCleanup` once, grant the requested permissions and check that the time trigger for `deleteExpiredGames` exists. Game generation requires this trigger.
4. Choose **Deploy → Manage deployments → Edit → New version → Deploy** for the same web app. Keep the existing URL, execution identity and public access used for the archive. Do not send billing credentials to any other deployment.
5. Run `bash deploy-game-table.sh --check` and then `bash deploy-game-table.sh --publish` in the parent Call4All folder. This packages the Call4Food branding and game changes together. Website publishing alone cannot update the Apps Script deployment.
6. Confirm that bill history still opens. With a real generated and paid food bill, verify the private link, result and coupon in the billing workspace before sharing the offer widely. Avoid sharing test links or private staff credentials.

## Staff workflow

- Open a saved food bill, select **Generate Game Table**, verify the final amount has been paid and tick **Full payment received**. This is manual payment confirmation. The service checks the saved bill, amount and version. It does not check a payment gateway.
- Generate the link and share it privately with the payer. Repeat generation returns the same game. Anyone with the full link can play. The public Game ID alone cannot open it.
- Open **Game results**, enter the 12-character ID and compare the coupon code and bill. Verify the order is still eligible. Apply 20% to the next food order manually in the discount field, then mark the coupon used. Each code can be marked used once. Billing users with the existing repository write credential can perform this operation.
- Five completed rounds unlock the fixed 20% coupon regardless of wins. The browser reports each round's result. The server validates distinct rounds, enforces a single coupon and sets the percentage. Scores are for information, not independently verified competitive results.
- A final paid food bill above ₹700 after discounts and GST or a confirmed 1BHK or 2BHK booking qualifies for a free weekend trip independently of the game. Weekend Crew confirms the reference and trip details on WhatsApp. The site does not automatically reserve seats.
- Use the existing GitHub CSV workspace. Offline drafts, beverage bills and the optional Python billing mode do not issue links.

## Retention and operation

Game records are private Apps Script properties. Pending games expire five days after issue. After completion the score and coupon expire five days later. Access ends at expiry and the next cleanup trigger removes the record. Monitor trigger failures and property storage in Apps Script. Deletion does not affect invoices or copies of links shared through WhatsApp. If the deployment is retired, keep cleanup running until all records expire.

Run `node tests/game-table.cjs` and `python3 tests/run_game_table_browser.py` in the website repository for local checks. Both use fake services.
