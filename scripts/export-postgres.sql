BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

SELECT json_build_object(
  'accounts', COALESCE((
    SELECT json_agg(json_build_object('id', id, 'name', name, 'type', type) ORDER BY id)
    FROM account
  ), '[]'::json),
  'categories', COALESCE((
    SELECT json_agg(json_build_object(
      'id', id,
      'name', name,
      'excludeFromCashFlow', exclude_from_cash_flow
    ) ORDER BY id)
    FROM category
  ), '[]'::json),
  'transactions', COALESCE((
    SELECT json_agg(json_build_object(
      'id', id,
      'date', date::text,
      'accountId', account_id
    ) ORDER BY id)
    FROM transactions
  ), '[]'::json),
  'details', COALESCE((
    SELECT json_agg(json_build_object(
      'id', id,
      'transactionId', transaction_id,
      'amount', amount::text,
      'categoryId', category_id,
      'aiCategoryId', "aiCateogryId",
      'description', description
    ) ORDER BY id)
    FROM transactiondetails
  ), '[]'::json)
);

COMMIT;
