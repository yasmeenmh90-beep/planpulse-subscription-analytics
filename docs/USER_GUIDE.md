# User guide

## Everyday tasks

**Decide who to contact.** Open Overview. "Accounts to contact" lists accounts at risk, largest first, with the reason and a suggested step.

**Add a paying customer.** Customers, Add customer, then Start subscription on their page. First-time customers get the plan's trial unless you skip it.

**Change a plan or seats.** On the customer page choose Change plan. The dialog shows today's charge before you confirm.

**Collect a failed payment.** Open the customer, choose Edit and update the card. Then open the open invoice and choose Retry payment.

**Cancel.** Choose the end of the period or right now. Until the period ends, Keep subscription withdraws it.

**Change a price.** Pricing locks once a plan has been used. Archive the plan and add a new one. Existing subscribers stay on the old plan until you move them.

**See who did something.** Audit log, then open an entry to see the record before and after.

**Switch theme.** Use Dark theme or Light theme at the bottom of the menu. The app follows your system setting until you choose.

## Simulated cards

| Card | What happens |
|---|---|
| Card that always works | Every charge succeeds |
| Fails once, then works | The first charge on each invoice fails and the retry succeeds |
| Always declined, Expired card | Every charge fails, so the subscription ends after four attempts |

## Ten-minute demo

Reset first with `npm run db:seed -- --reset`, then sign in as the billing manager.

1. **Overview.** Point out MRR, then the contact list. Explain that it answers "who do we call?"
2. **Open an account with an overdue payment.** Show its failed invoice and next retry date.
3. **Billing activity.** Choose Skip ahead 7 days. Show the new events, and that all data checks still pass.
4. **Back to the account.** If it is still past due, change the card to one that works and retry the open invoice. The account returns to Active. If the retries ran out, show the write-off instead.
5. **Another customer.** Choose Change plan, add seats, and explain the prorated charge.
6. **Sign in as support.** Analytics is gone from the menu, and opening `/overview` directly is refused.
7. **Sign in as admin.** Find all of it in the Audit log.
