/**
 * 弹窗内的经纬度复制块——航点（FAA CIFP）等 HTML 字符串弹窗复用。
 *
 * 默认只展示十进制度一行（formatDD），点击箭头才展开完整的
 * CoordCopyList（十进制度/度分秒/MGRS/UTM，逐行独立复制）。
 * 由 createPortal 挂进共享弹窗的占位节点，见 WaypointsLayer。
 */

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { formatDD } from "../../utils/coordinateFormat";
import CoordCopyList from "./CoordCopyList";
import { useCatalog } from "../../i18n/catalog";
import { P6A_MAP_LAYERS } from "../../i18n/catalogs/p6aMapLayers";

export default function WaypointCoordCopy({ lat, lon }: { lat: number; lon: number }) {
  const [expanded, setExpanded] = useState(false);
  const tx = useCatalog(P6A_MAP_LAYERS, "p6aMapLayers");

  return (
    <div className="wp-coord">
      <button
        type="button"
        className="wp-coord-toggle"
        aria-expanded={expanded}
        aria-label={expanded ? tx("waypointCollapse") : tx("waypointExpandCopy")}
        onClick={() => setExpanded((v) => !v)}
      >
        <span className="wp-coord-label">{tx("waypointLabel")}</span>
        <span className="wp-coord-dd">{formatDD(lat, lon)}</span>
        <ChevronDown className={`wp-coord-arrow${expanded ? " expanded" : ""}`} size={13} aria-hidden="true" />
      </button>
      {expanded && (
        <div className="wp-coord-list"><CoordCopyList lat={lat} lon={lon} /></div>
      )}
    </div>
  );
}
