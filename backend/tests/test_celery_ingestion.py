"""Configuration tests for Celery ingestion reliability."""

from app.tasks import ingestion


def test_ingestion_tasks_have_real_retry_policy():
    for task in (ingestion.fetch_opensky_states, ingestion.fetch_openmeteo_weather):
        assert task.autoretry_for == (Exception,)
        assert task.retry_backoff
        assert task.retry_jitter is True
        assert task.soft_time_limit is not None
        assert task.time_limit is not None


def test_beat_registers_both_cleanup_tasks():
    calls = []

    class Sender:
        def add_periodic_task(self, schedule, signature, name):
            calls.append(name)

    ingestion.setup_periodic_tasks(Sender())

    assert "cleanup-old-positions" in calls
    assert "cleanup-old-weather" in calls
