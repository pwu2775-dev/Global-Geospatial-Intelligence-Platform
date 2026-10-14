// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import FlightHud from './FlightHud';
import { useFlightStore } from '../../../store/flightStore';
import { initialFlight } from '../../../utils/flight/model';
import type { FlightSession } from '../../../utils/flight/runtime';
afterEach(cleanup);
it('exposes mouse controls, dead-center indication and clickable throttle plus/minus', () => {
  useFlightStore.setState(s => ({ phase: 'flying', telemetry: initialFlight(114, 22, 1000, 0, 'prop'), config: { ...s.config, mouse: true } }));
  const session = { mouse: vi.fn(), adjustThrottle: vi.fn(), setMouseEnabled: vi.fn(), toggleGear: vi.fn(), setFlaps: vi.fn(), toggleBrake: vi.fn(), setUnlockRoll: vi.fn(), setFov: vi.fn() } as unknown as FlightSession;
  render(<FlightHud session={session} />);
  fireEvent.click(screen.getByRole('button', { name: '油门增大' })); expect(session.adjustThrottle).toHaveBeenCalledWith(.05);
  fireEvent.click(screen.getByRole('button', { name: '油门减小' })); expect(session.adjustThrottle).toHaveBeenCalledWith(-.05);
  fireEvent.click(screen.getByRole('button', { name: '鼠标开 M' })); expect(session.setMouseEnabled).toHaveBeenCalledWith(false);
  fireEvent.click(screen.getByRole('button', { name: '切换起落架' })); expect(session.toggleGear).toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('飞行襟翼'), { target: { value: String(2 / 3) } }); expect(session.setFlaps).toHaveBeenCalledWith(2 / 3);
  fireEvent.click(screen.getByRole('button', { name: '切换地面刹车' })); expect(session.toggleBrake).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '解除横滚限位' })); expect(session.setUnlockRoll).toHaveBeenCalledWith(true);
  fireEvent.change(screen.getByLabelText('飞行 FOV'), { target: { value: '90' } }); expect(session.setFov).toHaveBeenCalledWith(90);
  const overlay = screen.getByLabelText('Cesium 模拟飞行');
  vi.spyOn(overlay, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1000, height: 600 } as DOMRect);
  fireEvent.mouseMove(overlay, { clientX: 750, clientY: 350 });
  expect(session.mouse).toHaveBeenLastCalledWith(.75, .25);
  fireEvent.mouseLeave(overlay); expect(session.mouse).toHaveBeenLastCalledWith(0, 0);
});
