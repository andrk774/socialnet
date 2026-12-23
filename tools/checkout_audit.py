"""Aggregate, read-only reconciliation against the SocialNet PostgreSQL service."""

import asyncio
import json
import sys

SQL = b"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '8s';
SET LOCAL lock_timeout = '1s';
WITH sums AS (
  SELECT payment_id, sum(amount_kopecks) kopecks FROM payment_refunds GROUP BY payment_id
), problems AS (
  SELECT p.id,
    (p.transaction_id IS NOT NULL AND
        (t.kind IS DISTINCT FROM 'purchase' OR t.amount IS DISTINCT FROM p.coins
         OR a.kind IS DISTINCT FROM 'user' OR a.owner_id IS DISTINCT FROM p.user_id
         OR t.idempotency_key IS DISTINCT FROM ('pay:' || p.id::text))) bad_credit,
    (p.refunded_kopecks <> coalesce(s.kopecks,0)
     OR p.refunded_kopecks > p.amount_kopecks) bad_refund,
    (p.status='created' AND p.created_at < now()-interval '15 minutes') stale
  FROM payments p
  LEFT JOIN wallet_transactions t ON t.id=p.transaction_id
  LEFT JOIN accounts a ON a.id=t.to_account
  LEFT JOIN sums s ON s.payment_id=p.id
)
SELECT json_build_object(
  'credit_mismatches', count(*) FILTER(WHERE bad_credit),
  'refund_mismatches', count(*) FILTER(WHERE bad_refund),
  'stale_reservations', count(*) FILTER(WHERE stale),
  'unlinked_credits',(SELECT count(*) FROM wallet_transactions t
    WHERE t.kind='purchase' AND t.idempotency_key LIKE 'pay:%'
    AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.transaction_id=t.id))
) FROM problems;
COMMIT;
"""


async def reconcile():
    proc = await asyncio.create_subprocess_exec(
        "docker",
        "exec",
        "-i",
        "mango-ecosystem-socialnet-db-1",
        "sh",
        "-c",
        'exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
    )
    try:
        async with asyncio.timeout(16):
            raw, _ = await proc.communicate(SQL)
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()
    if proc.returncode:
        raise RuntimeError("Reconciliation unavailable")
    data = json.loads(raw)
    if set(data) != {
        "credit_mismatches",
        "refund_mismatches",
        "unlinked_credits",
        "stale_reservations",
    } or any(type(n) is not int or n < 0 for n in data.values()):
        raise ValueError("Unexpected report format")
    print(json.dumps(data, sort_keys=True))
    return int(any(data.values()))


if __name__ == "__main__":
    sys.exit(asyncio.run(reconcile()))
