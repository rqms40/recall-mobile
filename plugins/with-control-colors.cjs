const {
  AndroidConfig: { Colors, Styles },
  withAndroidColors,
  withAndroidColorsNight,
  withAndroidStyles,
} = require('expo/config-plugins');
const palette = require('../src/components/control-colors.cjs');

// Android XML uses #AARRGGBB while React Native uses #RRGGBBAA.
function resources(tones) {
  return (project) => {
    for (const [key, color] of Object.entries(tones)) {
      project.modResults = Colors.assignColorValue(project.modResults, {
        name: 'recall_' + key,
        value: color.length === 9 ? '#' + color.slice(7) + color.slice(1, 7) : color,
      });
    }
    return project;
  };
}

module.exports = function withControlColors(config) {
  withAndroidColors(config, resources(palette.light));
  withAndroidColorsNight(config, resources(palette.dark));
  return withAndroidStyles(config, (project) => {
    const app = Styles.getAppThemeGroup();
    const dialog = { name: 'RecallAlert', parent: 'ThemeOverlay.AppCompat.Dialog.Alert' };
    function put(parent, name, value) {
      project.modResults = Styles.assignStylesValue(project.modResults, {
        add: true,
        parent,
        name,
        value,
      });
    }
    // Native text handles, switches and buttons can read either an AppCompat
    // or a platform attribute, including inside React Native's AlertDialog.
    for (const parent of [app, dialog]) {
      for (const prefix of ['', 'android:']) {
        put(parent, prefix + 'colorAccent', '@color/recall_accent');
        put(parent, prefix + 'colorControlActivated', '@color/recall_accent');
        put(parent, prefix + 'colorControlHighlight', '@color/recall_ripple');
      }
      put(parent, 'android:textColorHighlight', '@color/recall_selection');
    }
    put(app, 'alertDialogTheme', '@style/RecallAlert');
    return project;
  });
};
