// The home screen, in order. An entry is one of:
//   '<app id>'                                              an app
//   { folder: '<id>', name: '<its name>', apps: ['<app id>', …] }   a folder of apps
//   { widget: 'clock' }                                     the clock tile (time, date, app chips)
// To add an app: make apps/<id>/app.js and apps/<id>/app.css, then add its id here, on the
// home screen itself or inside a folder. A page is a square grid that fits what is on it:
// two by two for up to four tiles, three by three for up to nine; more go on further pages.
export default [
  { widget: 'clock' },
  { folder: 'samples', name: 'Samples', apps: ['pairs', 'peek', 'tictac', 'slide', 'dice', 'ghost', 'sketch', 'pixel', 'timer'] },
  { folder: 'custom', name: 'Custom', apps: ['render', 'studies'] },
  { folder: 'system', name: 'System', apps: ['settings'] },
];
