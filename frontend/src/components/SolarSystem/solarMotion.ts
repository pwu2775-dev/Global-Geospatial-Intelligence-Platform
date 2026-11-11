import { Cartesian3 } from "cesium";

/** 仅作采样间的显示插值，不外推星历。显式跳时清空，不把旧轨迹跨年代连线。 */
export class SolarMotion {
  private entries=new Map<number,{from:Cartesian3;to:Cartesian3;shown:Cartesian3;start:number}>();
  update(id:number,position:Cartesian3,now=performance.now()) {
    const old=this.entries.get(id);
    if(old && Cartesian3.equals(old.to,position))return;
    const from=old?Cartesian3.clone(this.position(id,now)!):Cartesian3.clone(position);
    this.entries.set(id,{from,to:Cartesian3.clone(position),shown:Cartesian3.clone(from),start:now});
  }
  position(id:number,now=performance.now()):Cartesian3|undefined {
    const entry=this.entries.get(id);if(!entry)return;
    return Cartesian3.lerp(entry.from,entry.to,Math.max(0,Math.min(1,(now-entry.start)/450)),entry.shown);
  }
  clear(){this.entries.clear();}
  remove(id:number){this.entries.delete(id);}
}
