export type GameSound = 'click' | 'step' | 'card' | 'trade' | 'stairs' | 'win';

let context: AudioContext | null = null;
let enabled = localStorage.getItem('zorvyx-sound') !== 'off';

export function soundEnabled() { return enabled; }
export function setSoundEnabled(value: boolean) {
  enabled = value;
  localStorage.setItem('zorvyx-sound', value ? 'on' : 'off');
  if (value) playSound('click');
}

export function playSound(kind: GameSound) {
  if (!enabled) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') void context.resume();
    const now = context.currentTime;
    const gain = context.createGain();
    gain.connect(context.destination);
    if (kind === 'step') {
      const buffer = context.createBuffer(1, Math.floor(context.sampleRate * .065), context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < data.length; index++) data[index] = (Math.random() * 2 - 1) * (1 - index / data.length);
      const source = context.createBufferSource();
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 480;
      source.buffer = buffer; source.connect(filter); filter.connect(gain);
      gain.gain.setValueAtTime(.032, now); gain.gain.exponentialRampToValueAtTime(.001, now + .065);
      source.start(now); source.stop(now + .07); source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
      return;
    }
    const tones: Record<Exclude<GameSound,'step'>, number[]> = {
      click: [470], card: [620, 930], trade: [540, 810], stairs: [330, 495], win: [523, 659, 784]
    };
    const notes = tones[kind];
    notes.forEach((frequency, index) => {
      const oscillator = context!.createOscillator();
      oscillator.type = kind === 'stairs' ? 'triangle' : 'sine';
      oscillator.frequency.setValueAtTime(frequency, now + index * .065);
      const noteGain = context!.createGain();
      noteGain.gain.setValueAtTime(.0001, now + index * .065);
      noteGain.gain.exponentialRampToValueAtTime(kind === 'click' ? .025 : .045, now + index * .065 + .01);
      noteGain.gain.exponentialRampToValueAtTime(.0001, now + index * .065 + .16);
      oscillator.connect(noteGain); noteGain.connect(gain);
      oscillator.start(now + index * .065); oscillator.stop(now + index * .065 + .17);
      oscillator.onended = () => { oscillator.disconnect(); noteGain.disconnect(); if (index === notes.length - 1) gain.disconnect(); };
    });
  } catch { /* Audio is optional when the browser blocks it. */ }
}
