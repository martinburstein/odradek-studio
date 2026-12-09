export const SETUP_CHECKLIST=Object.freeze([
 ['motorPower','Motor power on'],
 ['baseSecured','Base secured flat on the tabletop'],
 ['stationaryNoContact','Arm stationary, quiet and clear'],
 ['workspaceClear','600 mm workspace, space above and path clear'],
 ['stylusSecure','Stylus secure and clear; no loose load'],
 ['cablesSlack','Cables slack; damaged leads isolated and secured'],
 ['supervised','I’m supervising with the power switch within reach'],
 ['cameraView','Camera clearly shows the arm and workspace']
]);
export function validateSetupChecklist(value){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==SETUP_CHECKLIST.length||SETUP_CHECKLIST.some(([key])=>value[key]!==true))throw Error('Complete every setup checkbox for the current arm and workspace.');
 return Object.fromEntries(SETUP_CHECKLIST.map(([key])=>[key,true]));
}
export function setupIssue(message){
 if(!message)return '';
 if(/independent source-bound manual review/i.test(message))return 'The updated controls need their motion review refreshed. Arm movement is paused.';
 if(/movement history|reconciliation/i.test(message))return 'The last movement needs inspection and recovery before continuing.';
 if(/motor torque-enable/i.test(message))return 'Some motors are disabled. Check the arm’s power and motor setup.';
 return message;
}
