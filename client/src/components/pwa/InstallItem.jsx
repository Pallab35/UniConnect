import { Ic, ICON_PATHS } from '../ui/Icon';
import { useInstall, installApp, APP_VERSION } from '../../utils/install';

// Account menu row: "Download app", or the version once the app is on this device.
export function InstallItem({ onPick }) {
  const { installed } = useInstall();
  if (installed) {
    return (
      <div className="acct-item acct-app">
        <Ic d={ICON_PATHS.phone} size={18} />
        <span>App installed</span>
        <span className="acct-ver">Version {APP_VERSION}</span>
      </div>
    );
  }
  return (
    <button className="acct-item" role="menuitem" onClick={() => { installApp(); onPick(); }}>
      <Ic d={ICON_PATHS.download} size={18} />
      Download app
    </button>
  );
}
