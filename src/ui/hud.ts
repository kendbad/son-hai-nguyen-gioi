import { clamp } from '../core/math';
import { QUALITY_PRESETS, type FrameTelemetry, type QualityPresetId } from '../core/profiler';
import { MOOD_ORDER, MOODS } from '../render/atmosphere';
import { SPEED_TIERS, type FlightController } from '../flight/controller';
import { getRegionInfo, VIEWPOINTS, type MoodId } from '../world/worldConfig';

export interface HudCallbacks {
  onSelectViewpoint: (id: string) => void;
  onSelectMood: (id: MoodId) => void;
  onSelectQuality: (q: QualityPresetId) => void;
  onToggleSound: () => boolean;
}

export class PrimordialHud {
  private readonly shell: HTMLElement;
  private readonly restoreBtn: HTMLButtonElement;
  private readonly regionNameEl: HTMLElement;
  private readonly regionSubEl: HTMLElement;
  private readonly metricsEl: HTMLElement;
  private readonly perfEl: HTMLElement;
  private readonly soundBtn: HTMLButtonElement;
  private readonly autoBtn: HTMLButtonElement;
  private readonly helpModal: HTMLElement;

  private readonly viewBtns = new Map<string, HTMLButtonElement>();
  private readonly moodBtns = new Map<MoodId, HTMLButtonElement>();
  private readonly speedBtns = new Map<number, HTMLButtonElement>();
  private readonly qualityBtns = new Map<number, HTMLButtonElement>();

  private visible = true;
  private collapsed = false;

  constructor(
    root: HTMLElement,
    private readonly controller: FlightController,
    private readonly callbacks: HudCallbacks,
  ) {
    root.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'hud-shell';
    this.shell = shell;

    // --- TOP BAR ---
    const top = document.createElement('div');
    top.className = 'hud-top';

    const brand = document.createElement('div');
    brand.className = 'hud-brand-panel';
    brand.innerHTML = `
      <div class="hud-title-row">
        <span class="hud-title">SƠN HẢI NGUYÊN GIỚI</span>
        <span class="hud-era">Before Civilization</span>
      </div>
      <div class="hud-region" id="hud-region-name">Đại Lục Côn Luân</div>
      <div class="hud-region-sub" id="hud-region-sub">Địa chất nguyên thủy</div>
      <div class="hud-metrics" id="hud-metrics"></div>
    `;
    this.regionNameEl = brand.querySelector('#hud-region-name')!;
    this.regionSubEl = brand.querySelector('#hud-region-sub')!;
    this.metricsEl = brand.querySelector('#hud-metrics')!;

    const actions = document.createElement('div');
    actions.className = 'hud-actions';

    this.perfEl = document.createElement('div');
    this.perfEl.className = 'perf-pill';
    this.perfEl.textContent = '-- FPS';

    this.autoBtn = document.createElement('button');
    this.autoBtn.className = 'pill-btn';
    this.autoBtn.textContent = 'Tự Du Hành (P)';
    this.autoBtn.onclick = () => this.controller.setAutopilot(!this.controller.autopilot);

    this.soundBtn = document.createElement('button');
    this.soundBtn.className = 'pill-btn';
    this.soundBtn.textContent = 'Âm Thanh: Tắt';
    this.soundBtn.onclick = () => {
      const on = this.callbacks.onToggleSound();
      this.soundBtn.classList.toggle('active', on);
      this.soundBtn.textContent = on ? 'Âm Thanh: Bật' : 'Âm Thanh: Tắt';
    };

    const dockToggleBtn = document.createElement('button');
    dockToggleBtn.className = 'pill-btn';
    dockToggleBtn.textContent = 'Thu Gọn';

    const helpBtn = document.createElement('button');
    helpBtn.className = 'pill-btn';
    helpBtn.textContent = 'Điều Khiển';

    const hideBtn = document.createElement('button');
    hideBtn.className = 'pill-btn';
    hideBtn.textContent = 'Ẩn HUD (H)';
    hideBtn.onclick = () => this.setVisible(false);

    actions.append(this.perfEl, this.autoBtn, this.soundBtn, dockToggleBtn, helpBtn, hideBtn);
    top.append(brand, actions);

    // --- HELP OVERLAY ---
    const helpModal = document.createElement('div');
    helpModal.className = 'help-modal';
    helpModal.innerHTML = `
      <h3>Phi Hành Tự Do</h3>
      <div><b>W / A / S / D</b> hoặc <b>Phím mũi tên</b>: Bay tới / lùi / sang ngang</div>
      <div><b>Space / E</b>: Bay lên &nbsp;|&nbsp; <b>Shift / Q</b>: Hạ độ cao / lặn Thâm Hải</div>
      <div><b>Kéo Chuột</b>: Xoay góc nhìn tự nhiên</div>
      <div><b>1 · 2 · 3 · 4</b> hoặc <b>Cuộn chuột</b>: Đổi cấp tốc độ phi hành</div>
      <div><b>V</b>: Chuyển cảnh &nbsp;|&nbsp; <b>M</b>: Đổi khí quyển &nbsp;|&nbsp; <b>P</b>: Tự du hành &nbsp;|&nbsp; <b>H</b>: Ẩn HUD</div>
    `;
    this.helpModal = helpModal;
    helpBtn.onclick = () => {
      helpModal.classList.toggle('open');
      helpBtn.classList.toggle('active', helpModal.classList.contains('open'));
    };

    // --- BOTTOM DOCK + MOBILE TOUCH PAD ---
    const bottom = document.createElement('div');
    bottom.className = 'hud-bottom';

    const touchBar = this.createTouchControls();

    const dock = document.createElement('div');
    dock.className = 'dock-panel';

    dockToggleBtn.onclick = () => {
      this.collapsed = !this.collapsed;
      dock.style.display = this.collapsed ? 'none' : 'flex';
      dockToggleBtn.textContent = this.collapsed ? 'Mở Bảng' : 'Thu Gọn';
    };

    // Row 1: 11 Acceptance Viewpoints
    const viewRow = document.createElement('div');
    viewRow.className = 'dock-row';
    const viewLabel = document.createElement('span');
    viewLabel.className = 'dock-label';
    viewLabel.textContent = 'Cảnh Giới';
    const viewScroll = document.createElement('div');
    viewScroll.className = 'chip-scroll';
    for (const vp of VIEWPOINTS) {
      const btn = document.createElement('button');
      btn.className = 'chip';
      btn.textContent = `${vp.order}. ${vp.nameVi}`;
      btn.title = vp.descriptionVi;
      btn.onclick = () => this.callbacks.onSelectViewpoint(vp.id);
      this.viewBtns.set(vp.id, btn);
      viewScroll.appendChild(btn);
    }
    viewRow.append(viewLabel, viewScroll);

    // Row 2: 6 Atmospheric Moods
    const moodRow = document.createElement('div');
    moodRow.className = 'dock-row';
    const moodLabel = document.createElement('span');
    moodLabel.className = 'dock-label';
    moodLabel.textContent = 'Khí Quyển';
    const moodScroll = document.createElement('div');
    moodScroll.className = 'chip-scroll';
    for (const mId of MOOD_ORDER) {
      const mood = MOODS[mId];
      const btn = document.createElement('button');
      btn.className = 'chip';
      btn.textContent = mood.nameVi;
      btn.onclick = () => this.callbacks.onSelectMood(mId);
      this.moodBtns.set(mId, btn);
      moodScroll.appendChild(btn);
    }
    moodRow.append(moodLabel, moodScroll);

    // Row 3: 4 Speed Tiers + 4 Quality Presets
    const ctrlRow = document.createElement('div');
    ctrlRow.className = 'dock-row';
    const spdLabel = document.createElement('span');
    spdLabel.className = 'dock-label';
    spdLabel.textContent = 'Tốc Độ';
    const spdScroll = document.createElement('div');
    spdScroll.className = 'chip-scroll';
    for (const tier of SPEED_TIERS) {
      const btn = document.createElement('button');
      btn.className = 'chip';
      btn.textContent = `${tier.id + 1}. ${tier.nameVi} (${tier.speedMs} m/s)`;
      btn.onclick = () => this.controller.setSpeedTier(tier.id);
      this.speedBtns.set(tier.id, btn);
      spdScroll.appendChild(btn);
    }

    const qualLabel = document.createElement('span');
    qualLabel.className = 'dock-label';
    qualLabel.textContent = 'Đồ Họa';
    const qualScroll = document.createElement('div');
    qualScroll.className = 'chip-scroll';
    for (const q of QUALITY_PRESETS) {
      const btn = document.createElement('button');
      btn.className = 'chip';
      btn.textContent = q.labelVi;
      btn.onclick = () => this.callbacks.onSelectQuality(q.id);
      this.qualityBtns.set(q.id, btn);
      qualScroll.appendChild(btn);
    }
    ctrlRow.append(spdLabel, spdScroll, qualLabel, qualScroll);

    dock.append(viewRow, moodRow, ctrlRow);
    bottom.append(touchBar, dock);

    shell.append(top, bottom);
    root.append(shell, helpModal);

    // Restore HUD button when hidden
    const restoreBtn = document.createElement('button');
    restoreBtn.className = 'pill-btn hud-restore-btn';
    restoreBtn.textContent = 'Hiện HUD (H)';
    restoreBtn.onclick = () => this.setVisible(true);
    this.restoreBtn = restoreBtn;
    root.appendChild(restoreBtn);
  }

  private createTouchControls(): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'touch-controls';

    const pad = document.createElement('div');
    pad.className = 'touch-pad';
    const knob = document.createElement('div');
    knob.className = 'touch-knob';
    pad.appendChild(knob);

    let padTouchId: number | null = null;
    let vertVal = 0;
    let moveX = 0;
    let moveY = 0;

    const syncTouch = () => this.controller.setTouchMove(moveX, moveY, vertVal);

    const updateStick = (clientX: number, clientY: number) => {
      const rect = pad.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.38;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.left = `${34 + dx}px`;
      knob.style.top = `${34 + dy}px`;
      moveX = clamp(dx / maxR, -1, 1);
      moveY = clamp(-dy / maxR, -1, 1);
      syncTouch();
    };

    pad.addEventListener('touchstart', (e) => {
      e.preventDefault();
      if (padTouchId === null && e.changedTouches.length > 0) {
        padTouchId = e.changedTouches[0].identifier;
        updateStick(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
    });
    pad.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === padTouchId) updateStick(t.clientX, t.clientY);
      }
    });
    const resetStick = (e: TouchEvent) => {
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === padTouchId) {
          padTouchId = null;
          moveX = 0;
          moveY = 0;
          knob.style.left = '34px';
          knob.style.top = '34px';
          syncTouch();
        }
      }
    };
    pad.addEventListener('touchend', resetStick);
    pad.addEventListener('touchcancel', resetStick);

    const vertWrap = document.createElement('div');
    vertWrap.className = 'touch-vert';
    const upBtn = document.createElement('button');
    upBtn.className = 'touch-vert-btn';
    upBtn.textContent = 'Lên';
    const dnBtn = document.createElement('button');
    dnBtn.className = 'touch-vert-btn';
    dnBtn.textContent = 'Xuống';

    upBtn.addEventListener('touchstart', (e) => { e.preventDefault(); vertVal = 1; syncTouch(); });
    upBtn.addEventListener('touchend', () => { vertVal = 0; syncTouch(); });
    dnBtn.addEventListener('touchstart', (e) => { e.preventDefault(); vertVal = -1; syncTouch(); });
    dnBtn.addEventListener('touchend', () => { vertVal = 0; syncTouch(); });

    vertWrap.append(upBtn, dnBtn);
    wrap.append(pad, vertWrap);
    return wrap;
  }

  public setVisible(v: boolean, showRestore = true): void {
    this.visible = v;
    this.shell.classList.toggle('hud-hidden', !v);
    this.restoreBtn.classList.toggle('visible', !v && showRestore);
    if (!v) this.helpModal.classList.remove('open');
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public toggleVisible(): void {
    this.setVisible(!this.visible, true);
  }

  public syncActiveStates(
    activeViewId: string | null,
    activeMood: MoodId,
    activeQuality: QualityPresetId,
  ): void {
    for (const [id, btn] of this.viewBtns) {
      btn.classList.toggle('active', id === activeViewId);
    }
    for (const [id, btn] of this.moodBtns) {
      btn.classList.toggle('active', id === activeMood);
    }
    for (const [tier, btn] of this.speedBtns) {
      btn.classList.toggle('active', tier === this.controller.speedTier);
    }
    for (const [q, btn] of this.qualityBtns) {
      btn.classList.toggle('active', q === activeQuality);
    }
    this.autoBtn.classList.toggle('active', this.controller.autopilot);
  }

  public updateTelemetry(telemetry: FrameTelemetry): void {
    const [x, y, z] = this.controller.pos;
    const region = getRegionInfo(x, y, z);
    this.regionNameEl.textContent = region.nameVi;
    this.regionSubEl.textContent = region.subVi;

    const altStr = y >= 0
      ? `Cao độ ${Math.round(y).toLocaleString('en-US')} m`
      : `Độ sâu -${Math.abs(Math.round(y)).toLocaleString('en-US')} m`;
    const spdStr = `Tốc độ ${Math.round(this.controller.getCurrentSpeed())} m/s`;
    const coordStr = `(${(x / 1000).toFixed(1)}, ${(z / 1000).toFixed(1)}) km`;
    this.metricsEl.textContent = `${altStr} · ${spdStr} · ${coordStr}`;

    this.perfEl.textContent = `${telemetry.fps.toFixed(0)} FPS (${telemetry.frameMs.toFixed(1)} ms)`;
  }
}
