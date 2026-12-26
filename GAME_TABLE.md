# Call4Food Game Table

## Activate before publishing the website

1. Open the existing billing archive reader in [Google Apps Script](https://script.google.com/home). Match its web app deployment URL to `archiveUrl` in `data/billing-config.json`. The separate billing sheet importer does not serve this URL.
2. Save a copy of the current reader. Replace its reader code with the complete contents of `scripts/billing-sheet-reader.gs`. Keep a single doPost and doGet in the project. The file includes the existing history functions.
3. As the deployment owner, run `installGameCleanup` once, grant the requested permissions and check that the time trigger for `deleteExpiredGames` exists. Game generation requires this trigger.
4. Choose **Deploy → Manage deployments → Edit → New version → Deploy** for the same web app. Keep the existing URL, execution identity and public access used for the archive. Do not send billing credentials to any other deployment.
5. Open the existing web app URL. Check that `archiveVersion` is 1 and both `guestGames` and `cleanupReady` are true. If cleanup is missing, run `installGameCleanup` as the deployment owner.
6. Run `bash deploy-guest-game.sh --check` and then `bash deploy-guest-game.sh --publish` in the parent Call4All folder. Website publishing alone cannot update Apps Script.
7. Confirm that billing history opens. Test a guest link before offering games to customers.

## Staff workflow

- After an order, choose **Game Table · Bina bill** in the billing navigation and **Create Guest Game Table**. Copy the link or share it on WhatsApp. This creates a five-round game without writing a bill or changing stock. Guest scores are available under **Game results**. There is no coupon, cashback or trip benefit. Each new dialog creates a separate guest session. Retry inside the same dialog if the response is interrupted.
- For cashback, use the separate **Generate Game Table** button under the generated food bill total. Guest scores do not carry over.

- Open a saved food bill, select **Generate Game Table**, verify the final amount has been paid and tick **Full payment received**. This is manual payment confirmation. The service checks the saved bill, amount and version. It does not check a payment gateway.
- Generate the link and share it privately with the payer. Repeat generation returns the same game. Anyone with the full link can play. The public Game ID alone cannot open it.
- New tables require five wins to unlock one spin. The server draws one of 20%, 40%, 60%, 80% and 100% with equal probability and keeps that outcome on retries. Cashback is calculated on the linked final paid food bill, rounded to the nearest paise, with a minimum retained amount of ₹1. A ₹700 bill with a 100% spin returns ₹699.
- A paid bill of ₹700 or more also qualifies for a weekend trip regardless of game results. Use the amount before cashback. Confirmed 1BHK and 2BHK bookings independently qualify. Verify the reference with Weekend Crew on WhatsApp.
- Open **Game results**, enter the 12-character ID and check the original paid bill and spin result. Game wins are reported by the browser and are not independently verified by the server. Supervise play and check the result before authorizing any payment. Never approve solely from a screenshot.
- Check that the refund is pending and coordinate with the cashier to avoid duplicate payments. Return the displayed amount manually to the original payer and select **Mark refund paid** once. This records status only. Keep the actual payment receipt separately in your accounts. It does not transfer money, change the invoice or create an accounting entry.
- Existing tables issued under the previous terms retain the original 20% next-order coupon after completion and the original trip threshold. Honor those coupons using the existing discount field.
- Use the existing GitHub CSV workspace. Offline drafts, beverage bills and the optional Python billing mode do not issue links.

## Retention and operation

Game records are private Apps Script properties. Pending games expire five days after issue. The result and refund claim expire five days after completion. Access ends at expiry and the next cleanup trigger removes the record. Monitor trigger failures and property storage in Apps Script. Deletion does not affect invoices or copies of links shared through WhatsApp. If the deployment is retired, keep cleanup running until all records expire.

Run `node tests/game-table.cjs` and `python3 tests/run_game_table_browser.py` in the website repository for local checks. Both use fake services.
