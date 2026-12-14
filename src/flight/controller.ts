import { clamp, damp, type Vec3 } from '../core/math';
import type { TerrainSampler } from '../world/terrainSampler';
import { VIEWPOINTS, type ViewpointDef } from '../world/worldConfig';

export interface SpeedTier {
  id: 0 | 1 | 2 | 3;
  nameVi: string;
  speedMs: number;
}

export const SPEED_TIERS: SpeedTier[] = [
  { id: 0, nameVi: 'Thưởng Ngoạn', speedMs: 28 },
  { id: 1, nameVi: 'Du Hành', speedMs: 115 },
  { id: 2, nameVi: 'Lăng Không', speedMs: 460 },
  { id: 3, nameVi: 'Độ Hải', speedMs: 1_550 },
];

export class FlightController {
  public pos: Vec3 = [...VIEWPOINTS[0].pos];
  public yaw = VIEWPOINTS[0].yaw;
  public pitch = VIEWPOINTS[0].pitch;
  public roll = 0;
  public fovDeg = 58;

  public speedTier: 0 | 1 | 2 | 3 = VIEWPOINTS[0].speedTier;
  public speedMultiplier = 1.0;
  public autopilot = false;

  private vel: Vec3 = [0, 0, 0];
  private targetYaw = this.yaw;
  private targetPitch = this.pitch;
  private keys = new Set<string>();
  private touchMove = { x: 0, y: 0, vertical: 0 };
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private autopilotTime = 0;

  public onViewCycle?: () => void;
  public onMoodCycle?: () => void;
  public onHudToggle?: () => void;
  public onSpeedChange?: (tier: 0 | 1 | 2 | 3) => void;
  public onAutopilotChange?: (enabled: boolean) => void;

  public bindEvents(canvas: HTMLCanvasElement): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const code = e.code;
      this.keys.add(code);

      if (code === 'Digit1') this.setSpeedTier(0);
      else if (code === 'Digit2') this.setSpeedTier(1);
      else if (code === 'Digit3') this.setSpeedTier(2);
      else if (code === 'Digit4') this.setSpeedTier(3);
      else if (code === 'KeyV') this.onViewCycle?.();
      else if (code === 'KeyM') this.onMoodCycle?.();
      else if (code === 'KeyH') this.onHudToggle?.();
      else if (code === 'KeyP') this.setAutopilot(!this.autopilot);

      if (
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space' ||
        code === 'KeyE' ||
        code === 'KeyQ'
      ) {
        if (this.autopilot) this.setAutopilot(false);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.dragging = false;
    });

    canvas.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      this.dragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.targetYaw += dx * 0.0036;
      this.targetPitch = clamp(this.targetPitch - dy * 0.0032, -1.42, 1.42);
      if (this.autopilot) this.setAutopilot(false);
    });

    window.addEventListener('mouseup', () => {
      this.dragging = false;
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        this.speedMultiplier = clamp(this.speedMultiplier * factor, 0.35, 3.0);
      },
      { passive: false },
    );

    // Touch drag look on canvas
    let lookTouchId: number | null = null;
    canvas.addEventListener(
      'touchstart',
      (e) => {
        for (const t of Array.from(e.changedTouches)) {
          if (lookTouchId === null && t.target === canvas) {
            lookTouchId = t.identifier;
            this.lastPointerX = t.clientX;
            this.lastPointerY = t.clientY;
          }
        }
      },
      { passive: true },
    );

    canvas.addEventListener(
      'touchmove',
      (e) => {
        for (const t of Array.from(e.changedTouches)) {
          if (t.identifier === lookTouchId) {
            const dx = t.clientX - this.lastPointerX;
            const dy = t.clientY - this.lastPointerY;
            this.lastPointerX = t.clientX;
            this.lastPointerY = t.clientY;
            this.targetYaw += dx * 0.0046;
            this.targetPitch = clamp(this.targetPitch - dy * 0.0042, -1.42, 1.42);
            if (this.autopilot) this.setAutopilot(false);
          }
        }
      },
      { passive: true },
    );

    const endTouch = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === lookTouchId) lookTouchId = null;
      }
    };
    canvas.addEventListener('touchend', endTouch, { passive: true });
    canvas.addEventListener('touchcancel', endTouch, { passive: true });
  }

  public setTouchMove(x: number, y: number, vertical: number): void {
    this.touchMove.x = clamp(x, -1, 1);
    this.touchMove.y = clamp(y, -1, 1);
    this.touchMove.vertical = clamp(vertical, -1, 1);
    if ((Math.abs(x) > 0.05 || Math.abs(y) > 0.05 || Math.abs(vertical) > 0.05) && this.autopilot) {
      this.setAutopilot(false);
    }
  }

  public setSpeedTier(tier: 0 | 1 | 2 | 3): void {
    this.speedTier = tier;
    this.speedMultiplier = 1.0;
    this.onSpeedChange?.(tier);
  }

  public setAutopilot(enabled: boolean): void {
    this.autopilot = enabled;
    this.onAutopilotChange?.(enabled);
  }

  public applyViewpoint(vp: ViewpointDef): void {
    this.pos = [...vp.pos];
    this.yaw = vp.yaw;
    this.targetYaw = vp.yaw;
    this.pitch = vp.pitch;
    this.targetPitch = vp.pitch;
    this.roll = 0;
    this.vel = [0, 0, 0];
    this.setSpeedTier(vp.speedTier);
    this.setAutopilot(false);
  }

  public teleport(x: number, y: number, z: number, yaw: number, pitch: number): void {
    this.pos = [x, y, z];
    this.yaw = yaw;
    this.targetYaw = yaw;
    this.pitch = clamp(pitch, -1.42, 1.42);
    this.targetPitch = this.pitch;
    this.roll = 0;
    this.vel = [0, 0, 0];
  }

  public getCurrentSpeed(): number {
    return Math.hypot(this.vel[0], this.vel[1], this.vel[2]);
  }

  public getTargetSpeed(): number {
    return SPEED_TIERS[this.speedTier].speedMs * this.speedMultiplier;
  }

  public update(dt: number, sampler: TerrainSampler): void {
    const safeDt = clamp(dt, 0.001, 0.1);

    if (this.autopilot) {
      this.autopilotTime += safeDt;
      // Gentle scenic cruise circling coastline, waterfall bay, and mountain approach
      const baseSpeed = 140;
      this.targetYaw += 0.032 * safeDt;
      const desiredAlt = Math.max(sampler.sampleHeight(this.pos[0], this.pos[2]) + 320, 480 + Math.sin(this.autopilotTime * 0.15) * 260);
      this.targetPitch = clamp((desiredAlt - this.pos[1]) * 0.0018, -0.35, 0.35);

      const prevYaw = this.yaw;
      this.yaw = damp(this.yaw, this.targetYaw, 4.0, safeDt);
      this.pitch = damp(this.pitch, this.targetPitch, 3.0, safeDt);
      const yawRate = (this.yaw - prevYaw) / safeDt;
      this.roll = damp(this.roll, clamp(-yawRate * 0.45, -0.22, 0.22), 4.0, safeDt);

      const cp = Math.cos(this.pitch);
      const fwd: Vec3 = [Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp];
      this.vel[0] = damp(this.vel[0], fwd[0] * baseSpeed, 2.5, safeDt);
      this.vel[1] = damp(this.vel[1], fwd[1] * baseSpeed, 2.5, safeDt);
      this.vel[2] = damp(this.vel[2], fwd[2] * baseSpeed, 2.5, safeDt);
    } else {
      const prevYaw = this.yaw;
      this.yaw = damp(this.yaw, this.targetYaw, 16.0, safeDt);
      this.pitch = damp(this.pitch, this.targetPitch, 16.0, safeDt);

      let fwdIn = 0;
      let strafeIn = 0;
      let vertIn = 0;

      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwdIn += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwdIn -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafeIn += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafeIn -= 1;
      if (this.keys.has('Space') || this.keys.has('KeyE')) vertIn += 1;
      if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyQ')) vertIn -= 1;

      fwdIn = clamp(fwdIn + this.touchMove.y, -1, 1);
      strafeIn = clamp(strafeIn + this.touchMove.x, -1, 1);
      vertIn = clamp(vertIn + this.touchMove.vertical, -1, 1);

      const cp = Math.cos(this.pitch);
      const sy = Math.sin(this.yaw);
      const cy = Math.cos(this.yaw);
      const fwd: Vec3 = [sy * cp, Math.sin(this.pitch), -cy * cp];
      const right: Vec3 = [cy, 0, sy];

      let dirX = fwd[0] * fwdIn + right[0] * strafeIn;
      let dirY = fwd[1] * fwdIn + vertIn;
      let dirZ = fwd[2] * fwdIn + right[2] * strafeIn;
      const len = Math.hypot(dirX, dirY, dirZ);
      if (len > 1e-4) {
        dirX /= len;
        dirY /= len;
        dirZ /= len;
      }

      const maxSpeed = this.getTargetSpeed();
      const targetVx = dirX * maxSpeed;
      const targetVy = dirY * maxSpeed;
      const targetVz = dirZ * maxSpeed;

      const accelLambda = len > 1e-4 ? 6.5 : 5.2;
      this.vel[0] = damp(this.vel[0], targetVx, accelLambda, safeDt);
      this.vel[1] = damp(this.vel[1], targetVy, accelLambda, safeDt);
      this.vel[2] = damp(this.vel[2], targetVz, accelLambda, safeDt);

      const yawRate = (this.yaw - prevYaw) / safeDt;
      const bankTarget = clamp((-yawRate * 0.25 - strafeIn * 0.14) * clamp(this.getCurrentSpeed() / 90, 0.15, 1), -0.28, 0.28);
      this.roll = damp(this.roll, bankTarget, 7.0, safeDt);
    }

    this.pos[0] = clamp(this.pos[0] + this.vel[0] * safeDt, -110_000, 110_000);
    this.pos[1] = clamp(this.pos[1] + this.vel[1] * safeDt, -1_500, 16_000);
    this.pos[2] = clamp(this.pos[2] + this.vel[2] * safeDt, -110_000, 110_000);

    // Smooth terrain/seabed collision cushion while allowing seamless diving through water surface y=0
    const groundY = sampler.sampleHeight(this.pos[0], this.pos[2]);
    const minClearance = groundY < 0 ? groundY + 5.5 : groundY + 7.0;
    if (this.pos[1] < minClearance) {
      this.pos[1] = minClearance;
      if (this.vel[1] < 0) this.vel[1] = 0;
    }
  }
}
