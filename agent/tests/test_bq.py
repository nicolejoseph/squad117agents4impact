from tools.bq_client import run_query, get_table_id


table = get_table_id("complaints_embedded")


results = run_query(
   f"""
   SELECT request_id, state_code
   FROM `{table}`
   LIMIT 5
   """
)


print(results)
