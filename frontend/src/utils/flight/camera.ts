import { radians } from './model';
/** ENU direction and up; positive aircraft bank lowers the right wing. */
export function flightBasis(heading: number, pitch: number, roll: number) {
  const h = radians(heading), sh = Math.sin(h), ch = Math.cos(h), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const direction = [sh * cp, ch * cp, sp];
  const levelUp = [-sh * sp, -ch * sp, cp], right = [ch, -sh, 0];
  const up = levelUp.map((v, i) => v * Math.cos(roll) + right[i] * Math.sin(roll));
  return { direction, up };
}
