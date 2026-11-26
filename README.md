# sevsu-schedule-bot
Telegram-бот с расписанием СевГУ

Кнопки «На сегодня», «На завтра» и «На неделю» показывают расписание по московскому времени. Входная точка Cloudflare Workers находится в `worker.mjs`.

## Публикация в Cloudflare

1. Открой существующий Worker `pivka-ryvok-sevsu` и в меню **Settings → Builds** нажми **Connect**.
2. Выбери этот репозиторий и ветку `main`. Оставь корневую папку по умолчанию, поле **Build command** пустым и **Deploy command** со значением `npx wrangler deploy`.
3. После подключения изменения в `main` запускают публикацию. Статус можно посмотреть на вкладке **Deployments**.
4. После успешной публикации нажми «На завтра» в Telegram, чтобы проверить запрос расписания.

`BOT_TOKEN` и `WEBHOOK_SECRET` хранятся в настройках Worker в **Settings → Variables and Secrets**. Сохраняй их как **Secret**.

Ошибки загрузки расписания с зеркала появляются в логах Worker с сообщением `Schedule request failed`.
