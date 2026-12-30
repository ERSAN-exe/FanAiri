/**
 * 中国节日日期计算：按中国时区（UTC+8）计算公历节日、农历节日、清明与除夕。
 * 农历数据表与公历转农历算法参考 solarlunar（ISC License, https://github.com/yize/solarlunar）。
 * 返回的 key 与 sekai/data/characters_special.json 中的 holidays 对应。
 */
const DAY_MS = 24 * 60 * 60 * 1000;

export const HOLIDAY_NAMES = {
  'new-year': '元旦',
  'spring-festival-eve': '除夕',
  'spring-festival': '春节',
  'lantern-festival': '元宵节',
  qingming: '清明节',
  'labor-day': '劳动节',
  'children-day': '儿童节',
  'dragon-boat': '端午节',
  qixi: '七夕',
  'mid-autumn': '中秋节',
  'national-day': '国庆节',
  'double-ninth': '重阳节',
  valentine: '情人节',
  'white-day': '白色情人节',
  'april-fools': '愚人节',
  halloween: '万圣节',
  'christmas-eve': '平安夜',
  christmas: '圣诞节',
  'new-year-eve': '跨年夜',
};

const FIXED_SOLAR_HOLIDAYS = {
  '01-01': 'new-year',
  '02-14': 'valentine',
  '03-14': 'white-day',
  '04-01': 'april-fools',
  '05-01': 'labor-day',
  '06-01': 'children-day',
  '10-01': 'national-day',
  '10-31': 'halloween',
  '12-24': 'christmas-eve',
  '12-25': 'christmas',
  '12-31': 'new-year-eve',
};

const LUNAR_HOLIDAYS = [
  { key: 'spring-festival', month: 1, day: 1 },
  { key: 'lantern-festival', month: 1, day: 15 },
  { key: 'dragon-boat', month: 5, day: 5 },
  { key: 'qixi', month: 7, day: 7 },
  { key: 'mid-autumn', month: 8, day: 15 },
  { key: 'double-ninth', month: 9, day: 9 },
];

const LUNAR_MONTH_NAMES = [
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '十一月',
  '腊月',
];

// 农历 1900-2100 年的闰月与大小月信息表
const LUNAR_INFO = [
  0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2,
  0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977,
  0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970,
  0x06566, 0x0d4a0, 0x0ea50, 0x06e95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950,
  0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557,
  0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0,
  0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0,
  0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6,
  0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570,
  0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0,
  0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5,
  0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930,
  0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530,
  0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45,
  0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0,
  0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06b20, 0x1a6c4, 0x0aae0,
  0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4,
  0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0,
  0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160,
  0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a4d0, 0x0d150, 0x0f252,
  0x0d520,
];

function lunarYearDays(year) {
  let sum = 348;
  for (let mask = 0x8000; mask > 0x8; mask >>= 1) {
    if (LUNAR_INFO[year - 1900] & mask) sum += 1;
  }
  return sum + lunarLeapDays(year);
}

function lunarLeapMonth(year) {
  return LUNAR_INFO[year - 1900] & 0xf;
}

function lunarLeapDays(year) {
  if (!lunarLeapMonth(year)) return 0;
  return LUNAR_INFO[year - 1900] & 0x10000 ? 30 : 29;
}

function lunarMonthDays(year, month) {
  if (month > 12 || month < 1) return -1;
  return LUNAR_INFO[year - 1900] & (0x10000 >> month) ? 30 : 29;
}

/** 公历日期转农历（按公历日历日期计算，不涉及时区） */
function solarToLunar(year, month, day) {
  if (year < 1900 || year > 2100) return null;
  if (year === 1900 && month === 1 && day < 31) return null;
  const offset = Math.round(
    (Date.UTC(year, month - 1, day) - Date.UTC(1900, 0, 31)) / DAY_MS,
  );
  let index = 1900;
  let temp = 0;
  let rest = offset;
  for (; index < 2101 && rest > 0; index += 1) {
    temp = lunarYearDays(index);
    rest -= temp;
  }
  if (rest < 0) {
    rest += temp;
    index -= 1;
  }
  const lunarYear = index;
  const leap = lunarLeapMonth(lunarYear);
  let isLeap = false;
  for (index = 1; index < 13 && rest > 0; index += 1) {
    if (leap > 0 && index === leap + 1 && !isLeap) {
      index -= 1;
      isLeap = true;
      temp = lunarLeapDays(lunarYear);
    } else {
      temp = lunarMonthDays(lunarYear, index);
    }
    if (isLeap && index === leap + 1) isLeap = false;
    rest -= temp;
  }
  if (rest === 0 && leap > 0 && index === leap + 1) {
    if (isLeap) {
      isLeap = false;
    } else {
      isLeap = true;
      index -= 1;
    }
  }
  if (rest < 0) {
    rest += temp;
    index -= 1;
  }
  return { year: lunarYear, month: index, day: rest + 1, leap: isLeap };
}

const LUNAR_DIGITS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

function safeDate(date) {
  return date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function lunarDayLabel(day) {
  if (day === 10) return '初十';
  if (day === 20) return '二十';
  if (day === 30) return '三十';
  if (day < 10) return `初${LUNAR_DIGITS[day]}`;
  if (day < 20) return `十${LUNAR_DIGITS[day - 10]}`;
  return `廿${LUNAR_DIGITS[day - 20]}`;
}

/** 按中国标准时间（UTC+8）拆分公历日期 */
export function getChinaDateParts(date = new Date()) {
  const target = safeDate(date);
  const shifted = new Date(target.getTime() + 8 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return {
    year,
    month,
    day,
    date: `${year}-${pad2(month)}-${pad2(day)}`,
    monthDay: `${pad2(month)}-${pad2(day)}`,
  };
}

/** 返回中国农历月日（闰月时 leap 为 true） */
export function getLunarDate(date = new Date()) {
  const china = getChinaDateParts(date);
  const lunar = solarToLunar(china.year, china.month, china.day);
  if (!lunar) return null;
  const monthName = LUNAR_MONTH_NAMES[lunar.month - 1] || `${lunar.month}月`;
  const rawMonth = `${lunar.leap ? '闰' : ''}${monthName}`;
  return {
    year: lunar.year,
    month: lunar.month,
    day: lunar.day,
    leap: lunar.leap,
    rawMonth,
    text: `${rawMonth}${lunarDayLabel(lunar.day)}`,
  };
}

/** 清明日期（21 世纪寿星公式，4 月 4/5 日） */
function qingmingDay(year) {
  const shortYear = year % 100;
  const day = Math.floor(shortYear * 0.2422 + 4.81) - Math.floor(shortYear / 4);
  return Math.min(6, Math.max(4, day));
}

export function getSpecialDayInfo(date = new Date()) {
  const target = safeDate(date);
  const china = getChinaDateParts(target);
  const lunar = getLunarDate(target);
  const holidays = [];
  const addHoliday = (key) => {
    if (!HOLIDAY_NAMES[key] || holidays.some((item) => item.key === key)) return;
    holidays.push({ key, name: HOLIDAY_NAMES[key] });
  };

  const fixedKey = FIXED_SOLAR_HOLIDAYS[china.monthDay];
  if (fixedKey) addHoliday(fixedKey);

  if (china.month === 4 && china.day === qingmingDay(china.year)) {
    addHoliday('qingming');
  }

  if (lunar) {
    if (!lunar.leap) {
      const match = LUNAR_HOLIDAYS.find(
        (item) => item.month === lunar.month && item.day === lunar.day,
      );
      if (match) addHoliday(match.key);
    }
    const tomorrowLunar = getLunarDate(new Date(target.getTime() + DAY_MS));
    if (
      tomorrowLunar &&
      !tomorrowLunar.leap &&
      tomorrowLunar.month === 1 &&
      tomorrowLunar.day === 1
    ) {
      addHoliday('spring-festival-eve');
    }
  }

  return {
    date: china.date,
    monthDay: china.monthDay,
    lunar,
    holidays,
  };
}

