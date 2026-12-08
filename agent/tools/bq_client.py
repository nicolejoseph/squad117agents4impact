import os
from functools import lru_cache

from google.cloud import bigquery


@lru_cache(maxsize=1)
def get_bq_client() -> bigquery.Client:
    """
    Initialize a reusable BigQuery client using ADC.

    Supports local development and Agent Runtime.
    """
    return bigquery.Client(
        project=os.getenv("GOOGLE_CLOUD_PROJECT"),
        location=os.getenv("A4I_LOCATION", "US"),
    )


def run_query(
    sql: str,
    parameters: list | None = None,
) -> list[dict]:
    """
    Execute a parameterized BigQuery query and
    return the results as a list of dictionaries.
    """

    client = get_bq_client()

    job_config = bigquery.QueryJobConfig(
        query_parameters=parameters or []
    )

    rows = client.query(
        sql,
        job_config=job_config,
    ).result()

    return [dict(row) for row in rows]


def get_table_id(table_name: str) -> str:
    """
    Return a fully qualified BigQuery table ID.
    """

    project = get_bq_client().project
    dataset = os.getenv("BIGQUERY_DATASET", "a4i_housing")

    return f"{project}.{dataset}.{table_name}"