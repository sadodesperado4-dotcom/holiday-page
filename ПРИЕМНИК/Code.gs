/**
 * 🎄 ПРИЁМНИК ЗАЯВОК НОВОГОДНЕГО РОЗЫГРЫША
 *
 * Этот код вставляется в Google Apps Script — он принимает заявки
 * с сайта и записывает их строками в вашу Google Таблицу.
 *
 * СИЛА: ничего не нужно устанавливать, бесплатно, заявки видны сразу.
 */

// Имя листа (вкладки) в таблице, куда писать заявки
const SHEET_NAME = "Заявки";

/**
 * Вызывается, когда сайт отправляет заявку (POST).
 */
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const data = JSON.parse(e.postData.contents);

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(SHEET_NAME);
    }

    // Заголовок — один раз, в самую первую строку
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(["Время", "Имя", "Пожелание на 2027", "Магазин", "Адрес ПВЗ"]);
      sheet.getRange(1, 1, 1, 5).setFontWeight("bold");
    }

    // Защита от дублей: то же имя + тот же адрес не добавляем дважды
    const key = (String(data.name || "") + "|" + String(data.address || "")).trim().toLowerCase();
    if (key.trim() !== "|") {
      const existing = sheet.getRange(1, 2, Math.max(sheet.getLastRow(), 1), 4).getValues();
      for (const row of existing) {
        const k = (String(row[0]) + "|" + String(row[3])).trim().toLowerCase();
        if (k === key) return json({ ok: true, duplicate: true });
      }
    }

    sheet.appendRow([
      data.ts || new Date().toLocaleString("ru-RU"),
      data.name || "",
      data.wish || "",
      data.pickup || "",
      data.address || ""
    ]);

    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/**
 * GET-запрос со счётчиком: сайт показывает «Уже участвуют: N».
 */
function doGet(e) {
  const action = e && e.parameter && e.parameter.action;
  if (action === "count") {
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
    const n = sheet ? Math.max(sheet.getLastRow() - 1, 0) : 0;
    return json({ count: n });
  }
  return json({ ok: true });
}

function json(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
