from pathlib import Path

from app.services import ibtracs


CSV = '''SID,SEASON,BASIN,SUBBASIN,NAME,ISO_TIME,NATURE,LAT,LON,TRACK_TYPE,USA_WIND,USA_PRES,USA_SSHS,WMO_WIND,WMO_PRES,DIST2LAND
units,units,units,units,units,units,units,units,units,units,kt,mb,cat,kt,mb,km
2020WP01,2020,WP,MM,ALPHA,2020-01-01 00:00:00,TS,10,179,main,40,990,1,35,995,100
2020WP01,2020,WP,MM,ALPHA,2020-01-01 06:00:00,TS,11,181,main,,, ,45,985,80
2020WP01,2020,WP,MM,ALPHA,2020-01-01 06:00:00,TS,11,181,main,50,980,2,45,985,80
2020WP01,2020,WP,MM,ALPHA,2020-01-01 12:00:00,TS,12,182,spur,90,950,4,90,950,20
2021NA02,2021,NA,NA,NOT_NAMED,2021-02-01 00:00:00,DS,20,-70,main,,, ,,,300
X01,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X02,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X03,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X04,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X05,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X06,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X07,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X08,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X09,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X10,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X11,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X12,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X13,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X14,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X15,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X16,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X17,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X18,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X19,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
X20,2020,WP,MM,IGNORE,2020-01-01 00:00:00,TS,0,0,spur,20,1000,0,20,1000,0
'''


def test_build_selects_main_dedupes_and_normalizes(tmp_path: Path):
    source = tmp_path / "mini.csv"
    source.write_text(CSV, encoding="utf-8")
    db = tmp_path / "ibtracs.sqlite"
    counts = ibtracs.build_database(source, db)
    assert counts == {"storms": 2, "points": 3}
    alpha = ibtracs.get_storm(db, "2020WP01")
    assert alpha["max_wind_kt"] == 45
    assert alpha["min_pres_mb"] == 985
    assert alpha["points"][1]["lon"] == -179.0
    assert alpha["points"][1]["sshs"] == 0
    assert ibtracs.get_storm(db, "2021NA02")["name"] is None
    assert ibtracs.get_storm(db, "2021NA02")["points"][0]["wind_kt"] is None


def test_search_and_seasons(tmp_path: Path):
    source, db = tmp_path / "mini.csv", tmp_path / "ibtracs.sqlite"
    source.write_text(CSV, encoding="utf-8")
    ibtracs.build_database(source, db)
    assert ibtracs.search(db, q="alp")["total"] == 1
    assert ibtracs.search(db, basin="NA")["items"][0]["name"] is None
    assert ibtracs.seasons(db)["years"] == [2020, 2021]


def test_missing_wind_stays_unknown_not_depression(tmp_path: Path):
    """风速缺失必须保持未知：不能被当成 0 而着色成热带低压。"""
    source, db = tmp_path / "mini.csv", tmp_path / "ibtracs.sqlite"
    source.write_text(CSV, encoding="utf-8")
    ibtracs.build_database(source, db)
    storm = ibtracs.get_storm(db, "2021NA02")
    assert storm["max_wind_kt"] is None
    assert storm["category"] == "TC" and storm["catname"] == "热带气旋"
    assert storm["points"][0]["category"] == "TC"
    props = [f["properties"] for f in storm["track"]["features"] if f["properties"]["kind"] == "point"]
    assert props[0]["windspeed"] is None


def test_landfall_means_a_point_over_land(tmp_path: Path):
    """登陆=路径上有点位于陆地(DIST2LAND==0)，距陆 50 km 内不算。"""
    header = ("SID,SEASON,BASIN,SUBBASIN,NAME,ISO_TIME,NATURE,LAT,LON,TRACK_TYPE,USA_WIND,USA_PRES,USA_SSHS,"
              "WMO_WIND,WMO_PRES,DIST2LAND\nunits,units,units,units,units,units,units,units,units,units,kt,mb,cat,kt,mb,km\n")
    rows = ("A1,2020,WP,MM,NEAR,2020-01-01 00:00:00,TS,10,120,main,40,990,0,,,30\n"
            "B1,2020,WP,MM,HIT,2020-01-01 00:00:00,TS,10,120,main,40,990,0,,,0\n")
    source, db = tmp_path / "l.csv", tmp_path / "l.sqlite"
    source.write_text(header + rows, encoding="utf-8")
    ibtracs.build_database(source, db)
    assert ibtracs.get_storm(db, "A1")["landfall"] is False
    assert ibtracs.get_storm(db, "B1")["landfall"] is True
