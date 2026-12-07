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
      sheet.appendRow(["Время", "Имя", "Телеграм", "Магазин", "Адрес пункта выдачи"]);
      sheet.getRange(1, 1, 1, 5).setFontWeight("bold");
    }

    // Защита от дублей: тот же телеграм-ник не добавляем дважды
    const contact = String(data.contact || "").trim().toLowerCase();
    if (contact) {
      const existing = sheet.getRange(1, 3, Math.max(sheet.getLastRow(), 1), 1).getValues();
      for (const row of existing) {
        if (String(row[0]).trim().toLowerCase() === contact) {
          return json({ ok: true, duplicate: true });
        }
      }
    }

    sheet.appendRow([
      data.ts || new Date().toLocaleString("ru-RU"),
      data.name || "",
      data.contact || "",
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
