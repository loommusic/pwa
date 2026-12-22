import React from 'react';
import { Download, Monitor, PlusSquare, Share, Smartphone, Sparkles } from 'lucide-react';
import {
  ANDROID_RELEASES_URL,
  DESKTOP_RELEASES_URL,
  type PlatformInfo,
} from '../platform';

interface Props {
  platform: PlatformInfo;
}

export const PlatformGate: React.FC<Props> = ({ platform }) => {
  if (platform.mode === 'desktop') {
    return (
      <div className="gate-shell">
        <div className="gate-card">
          <div className="gate-logo-badge">
            <img src="./icons/loom-white.svg" alt="Loom" />
          </div>
          <div className="gate-pill">
            <Monitor size={14} />
            <span>{platform.desktopOs} Detected</span>
          </div>
          <h1>Get Loom for {platform.desktopOs}</h1>
          <p className="gate-sub">
            The Loom Web App is reserved for iOS. On {platform.desktopOs}, enjoy the full native
            desktop app with lossless DSP, Visual Lyrics, and Loom Connect.
          </p>
          <a
            className="gate-primary-btn"
            href={DESKTOP_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Download size={18} />
            <span>Download Loom Desktop</span>
          </a>
          <div className="gate-foot">
            Available for Windows (.exe), macOS (.dmg) &amp; Linux (.AppImage)
          </div>
        </div>
      </div>
    );
  }

  if (platform.mode === 'android') {
    return (
      <div className="gate-shell">
        <div className="gate-card">
          <div className="gate-logo-badge">
            <img src="./icons/loom-white.svg" alt="Loom" />
          </div>
          <div className="gate-pill">
            <Smartphone size={14} />
            <span>Android Detected</span>
          </div>
          <h1>Get Loom for Android</h1>
          <p className="gate-sub">
            The Loom Web App is reserved for iOS. Download the native Android app for background
            playback, auto-updates, Studio Tools, and Loom Connect.
          </p>
          <a
            className="gate-primary-btn"
            href={ANDROID_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Download size={18} />
            <span>Download Android APK</span>
          </a>
          <div className="gate-foot">
            Official signed APK from GitHub Releases • Or add to Home Screen to launch the PWA
          </div>
        </div>
      </div>
    );
  }

  // iOS Safari or iOS third-party browser (not yet installed to Home Screen)
  const isOtherBrowser = platform.mode === 'ios-other-browser';

  return (
    <div className="gate-shell ios-gate">
      <div className="gate-card">
        <div className="gate-logo-badge ios-app-icon">
          <img src="./icons/loom-white.svg" alt="Loom" />
        </div>
        <div className="gate-pill">
          <Sparkles size={14} />
          <span>Loom for iOS</span>
        </div>
        <h1>Add Loom to Home Screen</h1>
        <p className="gate-sub">
          {isOtherBrowser
            ? 'Open this link in Safari first, then add Loom to your Home Screen to launch the full app.'
            : 'Install Loom on your iPhone in 3 seconds — no App Store or IPA required. Once added, open Loom from your Home Screen.'}
        </p>

        <div className="ios-steps">
          <div className="ios-step">
            <div className="ios-step-num">1</div>
            <div className="ios-step-body">
              <div className="ios-step-title">
                Tap the <strong>Share</strong> button
                <span className="ios-inline-icon">
                  <Share size={14} />
                </span>
              </div>
              <div className="ios-step-desc">
                {isOtherBrowser
                  ? 'First open this URL in Apple Safari.'
                  : 'Located in the bottom toolbar of Safari.'}
              </div>
            </div>
          </div>

          <div className="ios-step">
            <div className="ios-step-num">2</div>
            <div className="ios-step-body">
              <div className="ios-step-title">
                Tap <strong>Add to Home Screen</strong>
                <span className="ios-inline-icon">
                  <PlusSquare size={14} />
                </span>
              </div>
              <div className="ios-step-desc">Scroll down in the share sheet and select it.</div>
            </div>
          </div>

          <div className="ios-step">
            <div className="ios-step-num">3</div>
            <div className="ios-step-body">
              <div className="ios-step-title">
                Tap <strong>Add</strong> &amp; open <strong>Loom</strong>
              </div>
              <div className="ios-step-desc">
                Launch the new Loom icon from your Home Screen to start listening.
              </div>
            </div>
          </div>
        </div>
      </div>

      {!isOtherBrowser && (
        <div className="safari-pointer">
          <span>Tap Share below</span>
          <div className="safari-pointer-arrow">↓</div>
        </div>
      )}
    </div>
  );
};
