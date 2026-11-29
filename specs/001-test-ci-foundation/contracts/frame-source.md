# Contract: Frame Source

The single way camera frames enter the app (FR-004 - FR-006, Principle III). The types live in
`@facebreak/core` (`packages/core/src/frames/`), so they are platform-free. Implementations
live in the app.

## Types (TypeScript, normative)

```ts
export interface Frame {
  readonly width: number;          // > 0
  readonly height: number;         // > 0
  readonly data: Uint8Array;       // RGBA8, length === width * height * 4
  readonly sequence: number;       // 0, 1, 2, ... per source
  readonly timestampMs: number;    // monotonic
  readonly sourceId: string;       // 'camera' or the fixture ID
}

export type FrameSourceState = 'idle' | 'starting' | 'running' | 'stopped' | 'failed';

export interface FrameSourceError {
  readonly code: 'fixture-not-found' | 'decode-failed' | 'camera-unavailable' | 'permission-denied';
  readonly message: string;        // includes the fixture ID for fixture errors
  readonly fixtureId?: string;
}

export interface FrameSource {
  readonly id: string;
  readonly state: FrameSourceState;
  start(): Promise<void>;          // resolves when running; rejects with FrameSourceError
  stop(): Promise<void>;           // idempotent
  subscribe(listener: (frame: Frame) => void): () => void;   // returns unsubscribe
  onError(listener: (error: FrameSourceError) => void): () => void;
}

export type FrameSourceConfig =
  | { kind: 'camera'; fps?: number }
  | { kind: 'fake'; fixtureId: string; fps?: number; loop?: boolean };

export type AppVariant = 'development' | 'test' | 'production';

/** Throws when config.kind === 'fake' and variant === 'production'. */
export function assertFrameSourceAllowed(config: FrameSourceConfig, variant: AppVariant): void;
```

## Behaviour

- Frames from the fake source are emitted in fixture order, at `fps` (default 5). A sequence
  loops when `loop` is `true` (the default). Otherwise the source moves to `stopped` after the
  last frame (US3 AC1).
- A frame's pixels are exactly the fixture PNG's decoded pixels (tests compare checksums).
- An unknown fixture ID moves the source to `failed` with `fixture-not-found`, and the error
  message contains the ID (US3 AC3). It never emits empty or black frames instead.
- The camera source never runs in automation (research A-2).

## Implementations

| Implementation | Location | Variants |
|----------------|----------|----------|
| `CameraFrameSource` | `src/adapters/camera/` (react-native-vision-camera 5.2.4) | all |
| `FakeFrameSource` | `src/testing/fake-frame-source.ts` (contains the sentinel `FACEBREAK_FAKE_FRAME_SOURCE`) | development, test |
| stub | `src/testing-stub/fake-frame-source.ts`, which throws | production (Metro alias) |

`createFrameSource(config, variant)` in `src/adapters/frame-source-factory.ts` calls
`assertFrameSourceAllowed` first.

## Release guarantee (FR-006)

- Jest: `createFrameSource({ kind: 'fake', ... }, 'production')` throws.
- `release-guard` check: the production JS bundle for both platforms contains no
  `FACEBREAK_FAKE_FRAME_SOURCE` string and no file from `fixtures/`.
