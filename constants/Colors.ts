// const tintColorLight = '#303030';
// const tintColorDark = '#fff';
// const tintColorDanger = '#b91c1c';


// export default {
//   light: {
//     text: '#000',
//     background: '#fff',
//     tint: tintColorLight,
//     tabIconDefault: '#ccc',
//     tabIconSelected: tintColorLight,
//     danger: tintColorDanger
//   },
//   dark: {
//     text: '#fff',
//     background: '#000',
//     tint: tintColorDark,
//     tabIconDefault: '#ccc',
//     tabIconSelected: tintColorDark,
//   },
// };

const primaryLight = '#6D5EF8';
const primaryLight70 = '#6D5EF8B2';
const primaryLight50 = '#6D5EF880';
const primaryLight20 = '#6D5EF833';

const primaryDark = '#8B7DFF';
const primaryDark70 = '#8B7DFFB2';
const primaryDark50 = '#8B7DFF80';
const primaryDark20 = '#8B7DFF33';

const successLight = '#22C55E';
const successLight70 = '#22C55EB2';
const successLight50 = '#22C55E80';
const successLight20 = '#22C55E33';

const successDark = '#22C55E';
const successDark70 = '#22C55EB2';
const successDark50 = '#22C55E80';
const successDark20 = '#22C55E33';

const warningLight = '#F59E0B';
const warningLight70 = '#F59E0BB2';
const warningLight50 = '#F59E0B80';
const warningLight20 = '#F59E0B33';

const warningDark = '#F59E0B';
const warningDark70 = '#F59E0BB2';
const warningDark50 = '#F59E0B80';
const warningDark20 = '#F59E0B33';

const errorLight = '#EF4444';
const errorLight70 = '#EF4444B2';
const errorLight50 = '#EF444480';
const errorLight20 = '#EF444433';

const errorDark = '#EF4444';
const errorDark70 = '#EF4444B2';
const errorDark50 = '#EF444480';
const errorDark20 = '#EF444433';

const infoLight = '#0EA5E9';
const infoLight70 = '#0EA5E9B2';
const infoLight50 = '#0EA5E980';
const infoLight20 = '#0EA5E933';

const infoDark = '#38BDF8';
const infoDark70 = '#38BDF8B2';
const infoDark50 = '#38BDF880';
const infoDark20 = '#38BDF833';

export default {
  light: {
    text: '#0F172A',
    text70: '#0F172AB2',
    text50: '#0F172A80',
    text20: '#0F172A33',

    textSecondary: '#475569',
    textSecondary70: '#475569B2',
    textSecondary50: '#47556980',
    textSecondary20: '#47556933',

    // Fond « groupé » façon iOS : les cartes blanches ressortent dessus
    background: '#F2F3F7',
    background70: '#F2F3F7B2',
    background50: '#F2F3F780',
    background20: '#F2F3F733',

    cardBackground: '#FFFFFF',
    cardBackground70: '#FFFFFFB2',
    cardBackground50: '#FFFFFF80',
    cardBackground20: '#FFFFFF33',

    elevated: '#F7F8FA',
    elevated70: '#F7F8FAB2',
    elevated50: '#F7F8FA80',
    elevated20: '#F7F8FA33',

    tint: primaryLight,
    tint70: primaryLight70,
    tint50: primaryLight50,
    tint20: primaryLight20,

    logo: primaryLight,
    logo70: primaryLight70,
    logo50: primaryLight50,
    logo20: primaryLight20,

    info: infoLight,
    info70: infoLight70,
    info50: infoLight50,
    info20: infoLight20,

    success: successLight,
    success70: successLight70,
    success50: successLight50,
    success20: successLight20,

    warning: warningLight,
    warning70: warningLight70,
    warning50: warningLight50,
    warning20: warningLight20,

    error: errorLight,
    error70: errorLight70,
    error50: errorLight50,
    error20: errorLight20,

    danger: errorLight,
    danger70: errorLight70,
    danger50: errorLight50,
    danger20: errorLight20,

    border: '#E1E4EA',
    border70: '#E1E4EAB2',
    border50: '#E1E4EA80',
    border20: '#E1E4EA33',

    // Gris secondaire plus contrasté, lisible sur blanc comme sur le fond gris
    muted: '#7A8597',
    muted70: '#7A8597B2',
    muted50: '#7A859780',
    muted20: '#7A859733',

    tabIconDefault: '#CBD5E1',
    tabIconDefault70: '#CBD5E1B2',
    tabIconDefault50: '#CBD5E180',
    tabIconDefault20: '#CBD5E133',

    tabIconSelected: primaryLight,
    tabIconSelected70: primaryLight70,
    tabIconSelected50: primaryLight50,
    tabIconSelected20: primaryLight20,
  },

  dark: {
    text: '#FAFAFA',
    text70: '#FAFAFAB2',
    text50: '#FAFAFA80',
    text20: '#FAFAFA33',

    textSecondary: '#D4D4D8',
    textSecondary70: '#D4D4D8B2',
    textSecondary50: '#D4D4D880',
    textSecondary20: '#D4D4D833',

    background: '#09090B',
    background70: '#09090BB2',
    background50: '#09090B80',
    background20: '#09090B33',

    cardBackground: '#18181B',
    cardBackground70: '#18181BB2',
    cardBackground50: '#18181B80',
    cardBackground20: '#18181B33',

    elevated: '#111114',
    elevated70: '#111114B2',
    elevated50: '#11111480',
    elevated20: '#11111433',

    tint: primaryDark,
    tint70: primaryDark70,
    tint50: primaryDark50,
    tint20: primaryDark20,

    logo: primaryDark,
    logo70: primaryDark70,
    logo50: primaryDark50,
    logo20: primaryDark20,

    info: infoDark,
    info70: infoDark70,
    info50: infoDark50,
    info20: infoDark20,

    success: successDark,
    success70: successDark70,
    success50: successDark50,
    success20: successDark20,

    warning: warningDark,
    warning70: warningDark70,
    warning50: warningDark50,
    warning20: warningDark20,

    error: errorDark,
    error70: errorDark70,
    error50: errorDark50,
    error20: errorDark20,

    danger: errorDark,
    danger70: errorDark70,
    danger50: errorDark50,
    danger20: errorDark20,

    border: 'rgba(255,255,255,0.08)',
    border70: 'rgba(255,255,255,0.056)',
    border50: 'rgba(255,255,255,0.04)',
    border20: 'rgba(255,255,255,0.016)',

    muted: '#A1A1AA',
    muted70: '#A1A1AAB2',
    muted50: '#A1A1AA80',
    muted20: '#A1A1AA33',

    tabIconDefault: '#71717A',
    tabIconDefault70: '#71717AB2',
    tabIconDefault50: '#71717A80',
    tabIconDefault20: '#71717A33',

    tabIconSelected: primaryDark,
    tabIconSelected70: primaryDark70,
    tabIconSelected50: primaryDark50,
    tabIconSelected20: primaryDark20,
  },
};