import Phaser from 'phaser';
import { SCENE_KEYS } from '@/config/GameConfig';
import { NativeBridge } from '@/platform/NativeBridge';
import { SaveManager } from '@/state/SaveManager';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: SCENE_KEYS.BOOT });
  }

  public create(): void {
    const save = SaveManager.load();
    NativeBridge.setHapticsEnabled(save.hapticsEnabled);
    void NativeBridge.initialize();

    this.cameras.main.setBackgroundColor('#06070a');
    this.scene.start(SCENE_KEYS.STUDIO_SPLASH);
  }
}
