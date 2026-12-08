// Đọc giờ mint người dùng nhập, ví dụ: "2026-12-20 20:00", "20/12/2026 20:00",
// có thể kèm múi giờ: "2026-12-20 20:00 +09:00" hoặc "... UTC".
const DEFAULT_OFFSET = process.env.TZ_OFFSET || '+07:00';

function offsetToMinutes(s) {
  if (/^(utc|gmt|z)$/i.test(s)) return 0;
  const m = /^([+-])(\d{1,2}):?(\d{2})?$/.exec(s);
  if (!m) return null;
  const v = Number(m[2]) * 60 + Number(m[3] || 0);
  return m[1] === '-' ? -v : v;
}

/** Trả về timestamp (ms) hoặc null nếu sai định dạng. */
function parseMintTime(input) {
  const s = input.trim().replace(/\s+/g, ' ');
  let y, mo, d, h, mi, tz;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?: ?(\S+))?$/.exec(s);
  if (m) [, y, mo, d, h, mi, tz] = m;
  else {
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2})(?: ?(\S+))?$/.exec(s);
    if (!m) return null;
    [, d, mo, y, h, mi, tz] = m;
  }
  const off = offsetToMinutes(tz || DEFAULT_OFFSET);
  if (off === null) return null;
  [y, mo, d, h, mi] = [y, mo, d, h, mi].map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const utc = Date.UTC(y, mo - 1, d, h, mi) - off * 60000;
  const check = new Date(utc + off * 60000);
  if (check.getUTCDate() !== d) return null; // ví dụ 31/02
  return utc;
}

/** Thời gian kiểu Discord: tự hiển thị theo múi giờ của từng người xem. */
const full = (ms) => `<t:${Math.floor(ms / 1000)}:F>`;
const relative = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;

function humanOffset(min) {
  if (min === 0) return 'ĐANG MINT';
  if (min % 1440 === 0) return `còn ${min / 1440} ngày`;
  if (min % 60 === 0) return `còn ${min / 60} giờ`;
  return `còn ${min} phút`;
}

module.exports = { parseMintTime, full, relative, humanOffset };
