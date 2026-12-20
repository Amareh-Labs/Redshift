import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';

export type ImpactIntensity = 'light' | 'medium' | 'heavy';

class NativeBridgeService {
  private initialized = false;
  private hapticsEnabled = true;

  public setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled;
  }

  public async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    if (!Capacitor.isNativePlatform()) {
      return;
    }

    try {
      await ScreenOrientation.lock({ orientation: 'landscape' });
    } catch {
      // Orientation is also locked in AndroidManifest.xml as fallback.
    }

    try {
      await StatusBar.hide();
    } catch {
      // Ignore if immersive flags already hide system bars.
    }

    App.addListener('backButton', ({ canGoBack }) => {
      window.dispatchEvent(
        new CustomEvent('shadow-ronin:android-back', { detail: { canGoBack } })
      );
    });
  }

  public async triggerHaptic(intensity: ImpactIntensity): Promise<void> {
    if (!this.hapticsEnabled || !Capacitor.isNativePlatform()) {
      return;
    }

    const styleMap: Record<ImpactIntensity, ImpactStyle> = {
      light: ImpactStyle.Light,
      medium: ImpactStyle.Medium,
      heavy: ImpactStyle.Heavy
    };

    try {
      await Haptics.impact({ style: styleMap[intensity] });
    } catch {
      // Device may have haptics disabled at OS level.
    }
  }
}

export const NativeBridge = new NativeBridgeService();
