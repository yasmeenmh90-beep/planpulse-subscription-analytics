# Metric definitions

Recurring revenue figures come from the `mrr_movements` ledger. "Now" is the billing date shown in the app. Months are calendar months in UTC.

| Metric | Definition |
|---|---|
| **MRR** | Price times seats for every active or past-due subscription. Annual plans count one twelfth, rounded to the cent. Trials and overage are excluded |
| **Annual run rate** | MRR times 12 |
| **Paying customers** | Customers whose MRR is above zero |
| **Customer churn, 30 days** | Customers paying 30 days ago who pay nothing now, divided by customers paying 30 days ago |
| **Net revenue retention** | Current MRR from customers who were paying 365 days ago, divided by their MRR then. New customers are excluded. Shows "n/a" if nobody was paying then |
| **Trial conversion** | Trials that ended in the last 90 days and turned into billing, divided by all trials that ended in that time. A canceled trial counts when it ends |
| **Cash collected** | Invoice totals by the month they were paid, after credit |
| **Retention by first paid month** | Share of customers who first paid in a month and are still paying at the end of each later month. The current month is measured today. Customers who return count again |

## MRR movement types

| Type | Meaning |
|---|---|
| New | First time a customer pays |
| Returned | A former customer subscribes again |
| Expansion, contraction | A plan or seat change raises or lowers MRR |
| Churn | A paid subscription ends, by choice or through failed payment |

## Accounts to contact

An active or past-due account is listed when any rule applies:

- it has an overdue payment;
- cancellation is scheduled;
- it has no usage in the last 30 days, or usage fell by at least half against the 30 days before. Both need the subscription to be 60 days old.

"MRR at risk" is the total MRR of the listed accounts. It is not a forecast.
