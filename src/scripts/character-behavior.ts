export const CHARACTER_STATES = [
  'idle', 'observe', 'anticipate', 'run', 'dodge', 'collide', 'recoil',
  'realize', 'push', 'struggle', 'exhausted', 'recover', 'think', 'idea',
  'jump', 'land', 'repair', 'celebrate',
] as const;

export type CharacterState = (typeof CHARACTER_STATES)[number];
type SceneVariant = 'connections' | 'workflow';
type StepTarget = 'edge' | 'center' | 'key-mid' | 'key-end' | 'top' | 'origin';
type StepAction = 'open' | 'test' | 'close' | 'exit';

interface BehaviorStep {
  state: CharacterState;
  duration: number;
  target?: StepTarget;
  action?: StepAction;
}

interface Pose {
  x: number;
  y: number;
  rotate: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
}

interface Eyes {
  x: number;
  y: number;
  scaleY: number;
  scale: number;
}

interface SceneMetrics {
  width: number;
  screenHeight: number;
  direction: 1 | -1;
  object: {
    weight: number;
    size: number;
    speed: number;
    position: number;
  };
}

const CLOSED_LID = 'perspective(1100px) rotateX(-76deg) scaleY(.28) translateY(5px)';
const OPEN_LID = 'perspective(1100px) rotateX(0deg) scaleY(1) translateY(0)';
const MOTION_TIME_SCALE = 1.8;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const SCENES: Record<SceneVariant, BehaviorStep[]> = {
  connections: [
    { state: 'idle', duration: 420 },
    { state: 'observe', duration: 620 },
    { state: 'anticipate', duration: 300 },
    { state: 'run', duration: 900, target: 'edge' },
    { state: 'collide', duration: 190 },
    { state: 'recoil', duration: 430 },
    { state: 'realize', duration: 420 },
    { state: 'think', duration: 650 },
    { state: 'idea', duration: 430 },
    { state: 'push', duration: 980, target: 'center', action: 'open' },
    { state: 'jump', duration: 500, target: 'key-mid' },
    { state: 'land', duration: 230 },
    { state: 'repair', duration: 1300, target: 'key-end' },
    { state: 'celebrate', duration: 650 },
    { state: 'anticipate', duration: 260 },
    { state: 'jump', duration: 680, target: 'top' },
    { state: 'land', duration: 520, action: 'close' },
    { state: 'recover', duration: 620, target: 'origin', action: 'exit' },
  ],
  workflow: [
    { state: 'idle', duration: 420 },
    { state: 'observe', duration: 650 },
    { state: 'anticipate', duration: 320 },
    { state: 'run', duration: 820, target: 'edge' },
    { state: 'dodge', duration: 480, target: 'center' },
    { state: 'collide', duration: 200 },
    { state: 'recoil', duration: 460 },
    { state: 'realize', duration: 420 },
    { state: 'push', duration: 680, target: 'center', action: 'test' },
    { state: 'struggle', duration: 920 },
    { state: 'exhausted', duration: 1100 },
    { state: 'recover', duration: 520 },
    { state: 'think', duration: 720 },
    { state: 'idea', duration: 460 },
    { state: 'push', duration: 900, target: 'center', action: 'open' },
    { state: 'jump', duration: 520, target: 'key-mid' },
    { state: 'land', duration: 230 },
    { state: 'repair', duration: 1250, target: 'key-end' },
    { state: 'celebrate', duration: 680 },
    { state: 'jump', duration: 680, target: 'top' },
    { state: 'land', duration: 520, action: 'close' },
    { state: 'recover', duration: 620, target: 'origin', action: 'exit' },
  ],
};

class CharacterBehaviorMachine {
  private root: HTMLElement;
  private variant: SceneVariant;
  private character: HTMLElement;
  private eyes: HTMLElement[];
  private lid: HTMLElement;
  private screen: HTMLElement;
  private activity: HTMLElement;
  private message: HTMLElement;
  private running = false;
  private controller?: AbortController;
  private animations = new Set<Animation>();
  private pose: Pose = { x: 0, y: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 };
  private eyePose: Eyes = { x: 0, y: 0, scaleY: 1, scale: 1 };

  constructor(root: HTMLElement, variant: SceneVariant) {
    this.root = root;
    this.variant = variant;
    this.character = root.querySelector<HTMLElement>('.project-character')!;
    this.eyes = [...root.querySelectorAll<HTMLElement>('.character-eye')];
    this.lid = root.querySelector<HTMLElement>('.laptop-screen-frame')!;
    this.screen = root.querySelector<HTMLElement>('.laptop-screen')!;
    this.activity = root.querySelector<HTMLElement>(variant === 'connections' ? '.connection-activity' : '.workflow-activity')!;
    this.message = root.querySelector<HTMLElement>('.character-message')!;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.controller = new AbortController();
    this.resetCycle();
    void this.loop(this.controller.signal);
  }

  stop() {
    this.running = false;
    this.controller?.abort();
    this.animations.forEach(animation => animation.cancel());
    this.animations.clear();
    this.resetCycle();
  }

  private async loop(signal: AbortSignal) {
    while (!signal.aborted) {
      for (const step of SCENES[this.variant]) {
        if (signal.aborted) return;
        await this.enter({ ...step, duration: Math.round(step.duration * MOTION_TIME_SCALE) }, signal);
      }
      if (signal.aborted) return;
      await this.wait(650, signal);
      this.resetCycle();
    }
  }

  private metrics(): SceneMetrics {
    const width = this.root.getBoundingClientRect().width;
    const screenHeight = this.lid.offsetHeight;
    const direction = this.variant === 'connections' ? 1 : -1;
    const size = clamp(screenHeight / 360, .72, 1.22);
    return {
      width,
      screenHeight,
      direction,
      object: {
        weight: this.variant === 'connections' ? 1 : 1.22,
        size,
        speed: this.variant === 'connections' ? 1.08 : .92,
        position: width * .5,
      },
    };
  }

  private target(target: StepTarget | undefined, metrics: SceneMetrics) {
    const direction = metrics.direction;
    const positions: Record<StepTarget, number> = {
      origin: 0,
      edge: direction * metrics.width * .075,
      center: direction * metrics.object.position * .84,
      'key-mid': direction * metrics.object.position * 1.14,
      'key-end': direction * metrics.object.position * 1.46,
      top: direction * metrics.object.position * .86,
    };
    return positions[target ?? 'origin'];
  }

  private async enter(step: BehaviorStep, signal: AbortSignal) {
    const metrics = this.metrics();
    this.root.dataset.behavior = step.state;
    this.root.dispatchEvent(new CustomEvent('characterstatechange', { detail: { state: step.state, variant: this.variant } }));
    const x = this.target(step.target, metrics);
    const direction = metrics.direction;
    const impact = clamp(metrics.object.weight * metrics.object.speed, .75, 1.35);

    switch (step.state) {
      case 'idle':
        await this.animatePose([
          { y: 0, rotate: 0, scaleX: 1, scaleY: 1 },
          { y: -3, rotate: direction * 1.5, scaleX: 1.01, scaleY: .99 },
          { y: 0, rotate: 0, scaleX: 1, scaleY: 1 },
        ], step.duration, 'ease-in-out', signal);
        break;
      case 'observe':
        await Promise.all([
          this.animatePose([{ rotate: direction * -7 }, { rotate: direction * 5 }, { rotate: direction * -3 }], step.duration, 'ease-in-out', signal),
          this.animateEyes([{ x: direction * 4, y: -3, scale: 1.12 }, { x: direction * 6, y: 1, scale: 1.05 }], step.duration, signal),
        ]);
        break;
      case 'anticipate':
        await Promise.all([
          this.animatePose([{ y: 0 }, { y: 5, rotate: direction * -12, scaleX: 1.13, scaleY: .76 }], step.duration, 'cubic-bezier(.55,0,.8,.45)', signal),
          this.animateEyes([{ x: direction * 5, y: 3, scaleY: .72 }], step.duration, signal),
        ]);
        break;
      case 'run':
        await this.animatePose([
          { x: this.pose.x, y: 4, rotate: direction * -10, scaleX: 1.1, scaleY: .82 },
          { x: x * .16, y: -10, rotate: direction * 8, scaleX: .95, scaleY: 1.06 },
          { x: x * .32, y: 0, rotate: direction * -7, scaleX: 1.06, scaleY: .92 },
          { x: x * .49, y: -11, rotate: direction * 8, scaleX: .94, scaleY: 1.07 },
          { x: x * .67, y: 0, rotate: direction * -6, scaleX: 1.06, scaleY: .92 },
          { x: x * .84, y: -9, rotate: direction * 7, scaleX: .96, scaleY: 1.05 },
          { x, y: -2, rotate: direction * 11, scaleX: 1.02, scaleY: .98 },
        ], step.duration / metrics.object.speed, 'cubic-bezier(.42,0,.58,1)', signal);
        break;
      case 'dodge': {
        const height = 54 + metrics.object.size * 32;
        await this.animatePose([
          { x: this.pose.x, y: 4, rotate: direction * -12, scaleX: 1.16, scaleY: .75 },
          { x: (this.pose.x + x) * .5, y: -height, rotate: direction * 22, scaleX: .9, scaleY: 1.12 },
          { x, y: -14, rotate: direction * -6, scaleX: 1.08, scaleY: .86 },
        ], step.duration, 'cubic-bezier(.42,0,.58,1)', signal);
        break;
      }
      case 'collide':
        await Promise.all([
          this.animatePose([{ x: this.pose.x + direction * 8, y: 1, rotate: direction * 5, scaleX: .62 / impact, scaleY: 1.22 * impact }], step.duration, 'cubic-bezier(.7,0,1,.5)', signal),
          this.animateEyes([{ x: direction * 5, y: 0, scaleY: .55, scale: 1.08 }], step.duration, signal),
          this.shakeLid(step.duration, direction, signal),
        ]);
        break;
      case 'recoil':
        await Promise.all([
          this.animatePose([
            { x: this.pose.x - direction * 38 * impact, y: -30 * impact, rotate: direction * -28, scaleX: .9, scaleY: 1.1 },
            { x: this.pose.x - direction * 56 * impact, y: 0, rotate: direction * -13, scaleX: 1.15, scaleY: .78 },
          ], step.duration, 'cubic-bezier(.16,1,.3,1)', signal),
          this.animateEyes([{ x: direction * -4, y: -3, scaleY: 1, scale: 1.3 }], step.duration, signal),
        ]);
        break;
      case 'realize':
        await Promise.all([
          this.animatePose([{ y: -5, rotate: direction * -4, scaleX: .96, scaleY: 1.08 }, { y: 0, rotate: 0, scaleX: 1, scaleY: 1 }], step.duration, 'ease-out', signal),
          this.animateEyes([{ x: direction * 5, y: -5, scaleY: 1, scale: 1.35 }], step.duration, signal),
        ]);
        break;
      case 'push':
        await this.push(step, x, metrics, signal);
        break;
      case 'struggle':
        await Promise.all([
          this.animatePose([
            { y: 1, rotate: direction * 14, scaleX: 1.18, scaleY: .7 },
            { y: -2, rotate: direction * 17, scaleX: 1.22, scaleY: .66 },
            { y: 2, rotate: direction * 13, scaleX: 1.2, scaleY: .69 },
            { y: 0, rotate: direction * 15, scaleX: 1.2, scaleY: .68 },
          ], step.duration, 'ease-in-out', signal),
          this.animateEyes([{ x: direction * 4, y: 3, scaleY: .42, scale: .95 }], step.duration, signal),
          this.nudgeLid(step.duration, direction, signal),
        ]);
        break;
      case 'exhausted':
        await Promise.all([
          this.animatePose([
            { y: 7, rotate: direction * -9, scaleX: 1.12, scaleY: .73 },
            { y: 4, rotate: direction * -7, scaleX: 1.08, scaleY: .78 },
            { y: 8, rotate: direction * -9, scaleX: 1.13, scaleY: .72 },
          ], step.duration, 'ease-in-out', signal),
          this.animateEyes([{ x: 0, y: 4, scaleY: .3, scale: .92 }, { x: direction * 2, y: 4, scaleY: .38, scale: .94 }], step.duration, signal),
        ]);
        break;
      case 'recover':
        await Promise.all([
          this.animatePose(step.action === 'exit'
            ? [{ x: x, y: -12, rotate: direction * 8, scaleX: .96, scaleY: 1.05, opacity: 1 }, { x: -direction * 44, y: 0, rotate: direction * -8, opacity: 0 }]
            : [{ y: -6, rotate: 0, scaleX: .94, scaleY: 1.08 }, { y: 0, scaleX: 1, scaleY: 1 }], step.duration, 'cubic-bezier(.16,1,.3,1)', signal),
          this.animateEyes([{ x: 0, y: -2, scaleY: 1, scale: 1 }], step.duration, signal),
        ]);
        break;
      case 'think':
        await Promise.all([
          this.animatePose([{ rotate: direction * -8, y: 0 }, { rotate: direction * 5, y: -3 }, { rotate: direction * -4, y: 0 }], step.duration, 'ease-in-out', signal),
          this.animateEyes([{ x: direction * -3, y: -5, scaleY: .9 }, { x: direction * 3, y: -5, scaleY: .9 }], step.duration, signal),
        ]);
        break;
      case 'idea':
        await Promise.all([
          this.animatePose([{ y: 3, scaleX: 1.08, scaleY: .84 }, { y: -13, rotate: 0, scaleX: .9, scaleY: 1.14 }, { y: 0, scaleX: 1, scaleY: 1 }], step.duration, 'cubic-bezier(.16,1,.3,1)', signal),
          this.animateEyes([{ x: direction * 4, y: -5, scaleY: 1, scale: 1.28 }], step.duration, signal),
        ]);
        break;
      case 'jump': {
        const top = step.target === 'top';
        const targetY = top ? -(metrics.screenHeight - 8) : -18;
        const arc = top ? targetY - 72 : -74;
        await this.animatePose([
          { x: this.pose.x, y: this.pose.y + 5, scaleX: 1.14, scaleY: .76, rotate: direction * -8 },
          { x: (this.pose.x + x) * .5, y: arc, scaleX: .9, scaleY: 1.12, rotate: direction * 16 },
          { x, y: targetY, scaleX: 1, scaleY: 1, rotate: direction * -3 },
        ], step.duration, 'cubic-bezier(.42,0,.58,1)', signal);
        break;
      }
      case 'land':
        if (step.action === 'close') await this.slamClose(step.duration, direction, signal);
        else await this.animatePose([{ y: this.pose.y + 5, scaleX: 1.16, scaleY: .7 }, { y: this.pose.y, scaleX: 1, scaleY: 1 }], step.duration, 'cubic-bezier(.16,1,.3,1)', signal);
        break;
      case 'repair':
        await this.repair(x, metrics, step.duration, signal);
        break;
      case 'celebrate':
        await this.celebrate(step.duration, direction, signal);
        break;
    }
  }

  private async push(step: BehaviorStep, x: number, metrics: SceneMetrics, signal: AbortSignal) {
    const direction = metrics.direction;
    await this.animatePose([
      { x: this.pose.x, y: -24, rotate: direction * -8, scaleX: .96, scaleY: 1.06 },
      { x, y: -18, rotate: direction * 13, scaleX: 1.14, scaleY: .76 },
    ], step.duration * .42, 'cubic-bezier(.16,1,.3,1)', signal);
    if (step.action === 'open') {
      await Promise.all([
        this.animatePose([{ y: -27, rotate: direction * 16, scaleX: 1.16, scaleY: .72 }, { y: -42, rotate: direction * 4, scaleX: .94, scaleY: 1.08 }], step.duration * .58, 'ease-out', signal),
        this.openLaptop(step.duration * .58, signal),
      ]);
    } else {
      await Promise.all([
        this.animatePose([{ y: -20, rotate: direction * 17, scaleX: 1.2, scaleY: .68 }, { y: -18, rotate: direction * 12, scaleX: 1.16, scaleY: .73 }], step.duration * .58, 'ease-in-out', signal),
        this.nudgeLid(step.duration * .58, direction, signal),
      ]);
    }
  }

  private async repair(x: number, metrics: SceneMetrics, duration: number, signal: AbortSignal) {
    const direction = metrics.direction;
    this.activity.style.opacity = '1';
    const start = this.pose.x;
    await Promise.all([
      this.animatePose([
        { x: start, y: -18, scaleX: 1.08, scaleY: .82 },
        { x: start + (x - start) * .3, y: -68, rotate: direction * 12, scaleX: .92, scaleY: 1.1 },
        { x: start + (x - start) * .45, y: -18, rotate: direction * -4, scaleX: 1.1, scaleY: .8 },
        { x: start + (x - start) * .72, y: -62, rotate: direction * -10, scaleX: .94, scaleY: 1.08 },
        { x, y: -18, rotate: 0, scaleX: 1.08, scaleY: .82 },
      ], duration, 'cubic-bezier(.2,.75,.2,1)', signal),
      this.animateElement(this.activity, [{ opacity: 0 }, { opacity: 1, offset: .32 }, { opacity: 1, offset: .8 }, { opacity: 0 }], duration, 'ease-out', signal),
    ]);
    this.activity.style.opacity = '0';
  }

  private async celebrate(duration: number, direction: number, signal: AbortSignal) {
    await Promise.all([
      this.animatePose([
        { y: -18, scaleX: 1.08, scaleY: .82 },
        { y: -62, rotate: direction * 12, scaleX: .9, scaleY: 1.12 },
        { y: -18, rotate: direction * -5, scaleX: 1.12, scaleY: .78 },
        { y: -42, rotate: direction * -10, scaleX: .94, scaleY: 1.07 },
        { y: -18, rotate: 0, scaleX: 1, scaleY: 1 },
      ], duration, 'cubic-bezier(.2,.75,.2,1)', signal),
      this.animateElement(this.message, [{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'translateY(0)', offset: .2 }, { opacity: 1, transform: 'translateY(0)', offset: .78 }, { opacity: 0, transform: 'translateY(-4px)' }], duration, 'ease-out', signal),
    ]);
  }

  private async openLaptop(duration: number, signal: AbortSignal) {
    this.screen.style.visibility = 'visible';
    await Promise.all([
      this.animateElement(this.lid, [
        { transform: CLOSED_LID },
        { transform: 'perspective(1100px) rotateX(-58deg) scaleY(.56) translateY(3px)', offset: .3 },
        { transform: 'perspective(1100px) rotateX(-18deg) scaleY(.9) translateY(1px)', offset: .72 },
        { transform: OPEN_LID },
      ], duration, 'cubic-bezier(.16,1,.3,1)', signal),
      this.animateElement(this.screen, [{ opacity: 0 }, { opacity: 0, offset: .18 }, { opacity: 1 }], duration, 'ease-out', signal),
    ]);
    this.lid.style.transform = OPEN_LID;
    this.screen.style.opacity = '1';
  }

  private async slamClose(duration: number, direction: number, signal: AbortSignal) {
    await Promise.all([
      this.animatePose([
        { y: this.pose.y, scaleX: 1, scaleY: 1 },
        { y: this.pose.y + 12, scaleX: 1.18, scaleY: .68, rotate: 0, offset: .28 },
        { y: this.pose.y - 18, scaleX: .92, scaleY: 1.08, rotate: direction * 17, offset: .58 },
        { y: 4, scaleX: 1.08, scaleY: .82, rotate: direction * 24 },
      ], duration, 'cubic-bezier(.3,.7,.2,1)', signal),
      this.animateElement(this.lid, [
        { transform: OPEN_LID },
        { transform: 'perspective(1100px) rotateX(5deg) scaleY(.98) translateY(3px)', offset: .22 },
        { transform: CLOSED_LID, offset: .7 },
        { transform: 'perspective(1100px) rotateX(-68deg) scaleY(.34) translateY(3px)', offset: .84 },
        { transform: CLOSED_LID },
      ], duration, 'cubic-bezier(.55,0,.75,.2)', signal),
      this.animateElement(this.screen, [{ opacity: 1 }, { opacity: 1, offset: .35 }, { opacity: 0, offset: .68 }, { opacity: 0 }], duration, 'linear', signal),
    ]);
    this.lid.style.transform = CLOSED_LID;
    this.screen.style.opacity = '0';
    this.screen.style.visibility = 'hidden';
  }

  private shakeLid(duration: number, direction: number, signal: AbortSignal) {
    return this.animateElement(this.lid, [
      { transform: CLOSED_LID },
      { transform: `${CLOSED_LID} translateX(${direction * 5}px)`, offset: .3 },
      { transform: `${CLOSED_LID} translateX(${direction * -3}px)`, offset: .62 },
      { transform: CLOSED_LID },
    ], duration, 'ease-out', signal);
  }

  private nudgeLid(duration: number, direction: number, signal: AbortSignal) {
    return this.animateElement(this.lid, [
      { transform: CLOSED_LID },
      { transform: `perspective(1100px) rotateX(-70deg) scaleY(.33) translate(${direction * 3}px, 4px)` },
      { transform: CLOSED_LID },
      { transform: `perspective(1100px) rotateX(-72deg) scaleY(.31) translate(${direction * 2}px, 4px)` },
      { transform: CLOSED_LID },
    ], duration, 'ease-in-out', signal);
  }

  private animatePose(frames: Array<Partial<Pose> & { offset?: number }>, duration: number, easing: string, signal: AbortSignal) {
    const start = { ...this.pose };
    const complete = frames.map(frame => ({ ...start, ...frame }));
    const keyframes = complete.map(frame => ({
      transform: this.poseTransform(frame),
      opacity: frame.opacity,
      offset: frame.offset,
      // Ease every leg of a multi-keyframe move. Applying easing only to the
      // animation timeline leaves the interpolation between poses linear.
      easing,
    }));
    const final = complete.at(-1)!;
    return this.animateElement(this.character, keyframes, duration, 'linear', signal).then(() => {
      this.pose = { x: final.x, y: final.y, rotate: final.rotate, scaleX: final.scaleX, scaleY: final.scaleY, opacity: final.opacity };
    });
  }

  private animateEyes(frames: Array<Partial<Eyes> & { offset?: number }>, duration: number, signal: AbortSignal) {
    const start = { ...this.eyePose };
    const complete = frames.map(frame => ({ ...start, ...frame }));
    const keyframes = complete.map(frame => ({ transform: this.eyeTransform(frame), offset: frame.offset }));
    const final = complete.at(-1)!;
    return Promise.all(this.eyes.map(eye => this.animateElement(eye, keyframes, duration, 'ease-in-out', signal))).then(() => {
      this.eyePose = { x: final.x, y: final.y, scaleY: final.scaleY, scale: final.scale };
    });
  }

  private animateElement(element: HTMLElement, frames: Keyframe[], duration: number, easing: string, signal: AbortSignal) {
    if (signal.aborted) return Promise.resolve();
    const animation = element.animate(frames, { duration, easing, fill: 'forwards' });
    this.animations.add(animation);
    const abort = () => animation.cancel();
    signal.addEventListener('abort', abort, { once: true });
    return animation.finished.then(() => true, () => false).then(completed => {
      if (completed && !signal.aborted) {
        try { animation.commitStyles(); } catch { /* Older browsers keep the filled frame. */ }
      }
      animation.cancel();
      this.animations.delete(animation);
      signal.removeEventListener('abort', abort);
    });
  }

  private poseTransform(pose: Pose) {
    return `translate3d(${pose.x}px, ${pose.y}px, 0) rotate(${pose.rotate}deg) scale(${pose.scaleX}, ${pose.scaleY})`;
  }

  private eyeTransform(eyes: Eyes) {
    return `translate(${eyes.x}px, ${eyes.y}px) scale(${eyes.scale}, ${eyes.scale * eyes.scaleY})`;
  }

  private wait(duration: number, signal: AbortSignal) {
    return new Promise<void>(resolve => {
      const timer = window.setTimeout(resolve, duration);
      signal.addEventListener('abort', () => {
        window.clearTimeout(timer);
        resolve();
      }, { once: true });
    });
  }

  private resetCycle() {
    const metrics = this.metrics();
    const startX = -metrics.direction * clamp(metrics.width * .08, 28, 56);
    this.pose = { x: startX, y: 0, rotate: 0, scaleX: 1, scaleY: 1, opacity: 1 };
    this.eyePose = { x: 0, y: 0, scaleY: 1, scale: 1 };
    this.character.style.transform = this.poseTransform(this.pose);
    this.character.style.opacity = '1';
    this.eyes.forEach(eye => { eye.style.transform = this.eyeTransform(this.eyePose); });
    this.lid.style.transform = CLOSED_LID;
    this.screen.style.opacity = '0';
    this.screen.style.visibility = 'hidden';
    this.activity.style.opacity = '0';
    this.message.style.opacity = '0';
    this.root.dataset.behavior = 'idle';
  }
}

export function createLaptopCharacterMachine(root: HTMLElement, variant: SceneVariant) {
  return new CharacterBehaviorMachine(root, variant);
}
