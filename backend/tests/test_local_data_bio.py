"""生物类本地数据集登记的结构断言。

只校验 ``DATASETS`` 里的元数据，**不联网、不下载**；上游可达性已在登记时用 httpx 实测。
"""

from app.services import local_data

BIOLOGY_IDS = ("gbif-backbone-simple", "iucn-redlist-gbif")


def test_biology_datasets_registered():
    for dataset_id in BIOLOGY_IDS:
        assert dataset_id in local_data.DATASETS
        item = local_data.DATASETS[dataset_id]
        assert item.id == dataset_id
        assert item.group == "biology"
        assert item.kind == "file"
        assert local_data.is_downloadable(item)


def test_biology_dataset_fields_are_sane():
    for dataset_id in BIOLOGY_IDS:
        item = local_data.spec(dataset_id)
        assert item.source_url.startswith(("http://", "https://"))
        assert item.source_url.lower().endswith((".gz", ".zip"))
        assert item.filename
        assert "." in item.filename
        assert item.approx_download_mb > 0
        assert item.approx_download_mb < 1024
        assert item.name.strip()
        assert item.description.strip()
        assert item.source_name.strip()
        assert item.license_note.strip()


def test_biology_ids_and_filenames_unique():
    ids = [item.id for item in local_data.DATASETS.values() if item.group == "biology"]
    assert len(ids) == len(set(ids))
    assert set(BIOLOGY_IDS) <= set(ids)
    filenames = [local_data.spec(dataset_id).filename for dataset_id in ids]
    assert len(filenames) == len(set(filenames))


def test_spec_roundtrip_preserves_biology_metadata():
    for dataset_id in BIOLOGY_IDS:
        from_registry = local_data.DATASETS[dataset_id]
        from_spec = local_data.spec(dataset_id)
        assert from_spec == from_registry
        assert from_spec.source_url == from_registry.source_url
        assert from_spec.filename == from_registry.filename
        assert from_spec.approx_download_mb == from_registry.approx_download_mb
