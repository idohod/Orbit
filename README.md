# Task, payments and requests manager

A personal app for planning tasks, tracking customer payments and handling customer requests to reschedule meetings.

It has three sections, **Tasks**, **Payments** and **Requests**, which you switch between at the top of the screen. Everything is saved to your Claude account, so you see the same data on every device you sign in on.

App: https://claude.ai/artifact/PZKk2fjvEdn3RewHWJt7qL

## Sign in with Google

The local version (`index.html`) opens on a sign-in screen. After you sign in with your Google account, the app shows your name and photo at the bottom of the sidebar, greets you by first name, and keeps your tasks and payments separately for each Google account on this device. 

**Several Google accounts on one computer:** click your name at the bottom of the sidebar (on a phone, the people icon at the top) to see the accounts on this computer, switch between them, choose *הוספת חשבון Google*, or sign out of one or all of them. Each account has its own companies, customers, tasks and payments. Switching doesn't ask for a password, so sign out on a shared computer. To use Calendar and Gmail, each account has to be a test user in Google Cloud (see below), and gives its own permission.

**Setup (once):**
1. In [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials), create an **OAuth client ID** of type **Web application**.
2. Under **Authorized JavaScript origins**, add the address you open the app from, for example `http://localhost:8000`.
3. Paste the client ID into `config.js`.
4. Open the app through a web server, not by double-clicking the file. For example, in this folder run `npx serve -l 8000 .` and open http://localhost:8000.

**Adding tasks to Google Calendar:** a new task is added to your main Google Calendar, unless you untick *Add to Google Calendar* in the form (the app remembers your choice). The event has the task's name, start time, length (from the duration, 30 minutes if empty), notes, priority and due date. The first time, Google asks you to allow calendar access. Tasks in your calendar show *✓ Google Calendar*. If adding fails, the task is still saved and a message says why. For this to work, in Google Cloud Console:
1. Turn on the [Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com) for your project.
2. On the OAuth consent screen, under **Data access**, add the scope `.../auth/calendar.events` (recommended).

**Limits:** there is no server, so sign-in only decides whose data to show on this device. Data is still stored in the browser and does not sync between devices.

## Companies

If you work for several companies, each one keeps its own tasks, payments and customers.

- **Switching:** the buttons under the page title show one company at a time, or *All companies* together. The totals, the daily summary and the customer list follow your choice. In *All companies*, each task, payment and customer shows which company it belongs to.
- **New items** go to the company you're looking at. The *Company* field in the form lets you pick another one. A PDF from a customer you already have goes to that customer's company.
- **Managing:** *✎ Manage companies* lets you add, rename and delete companies. Deleting a company also deletes its tasks and payments, after you confirm. You always keep at least one company.
- **Moving:** the ••• menu on each task and payment has *Move to company*. The item moves at once and the totals update.

## Editing and deleting (local version)

The ••• menu on each task and payment has:
- **Edit:** opens the form with the saved details. Change anything, including the company, and press *Save changes*. A task's due date moves with its date, unless the due date was different.
- **Delete:** removes it at once. *Undo* in the message at the bottom brings it back for 7 seconds.
- **Google Calendar:** editing a task that is in Google Calendar updates its event (if the event was deleted in Google Calendar, it's added again). You can also tick *Add to Google Calendar* when editing a task that isn't there yet. Deleting a task deletes its event too, once Undo is no longer offered.
- Everything saved before companies existed is in the first company ("My company"), which you can rename and then sort with *Move to company*.
- Tasks added to Google Calendar have the company name in the event description.

## Tasks

- **Task details:** name, duration (hours and minutes, or quick buttons from 15 minutes to 3 hours), date, start time, priority (High, Medium, Low), due date and optional notes.
- **Ordered by date:** tasks are listed by date and time, so a task for tomorrow always comes before a task for next week. Tasks on the same day are ordered by priority, High first. Each day shows how many tasks it has and their total time.
- **Other sort orders:** by priority or by due date.
- **Rescheduling:** the *Move to…* menu on each task moves it to today, tomorrow, one day later or earlier, one week later, or any date you pick. The list reorders at once, and you can undo a move.
- **Due-date warnings:** tasks show *Due today* or *Overdue*. A task scheduled after its due date also gets a warning.
- **Views and search:** Upcoming, Today, All and Done tabs, plus search by name or notes.
- **Daily summary:** time left today, tasks done today, open high-priority tasks and overdue tasks.
- **Editing:** tick tasks off, edit any field, or delete with undo.

## Customers per company (local version)

The *לקוחות* tab keeps a customer list for each company. The same customer can be in two companies, with a different rate in each.

- **Customer details:** name, email, phone, hourly rate and notes. Add one with *+ לקוח חדש*, or *+ לקוח* next to a company in *כל החברות*.
- **Each card shows** the number of meetings, their hours and how many are coming up, plus money paid, pending and not charged yet. *+ פגישה* opens a new meeting for that customer with their rate, and *עריכה* opens the details.
- **Renaming a customer** renames their meetings and income payments in that company too. **Deleting a customer** only removes them from the list; their meetings and payments stay.
- **Used everywhere:** the customer field in the task and payment forms suggests the customers of the chosen company. A new customer typed in a meeting or income payment is added to that company's list. Moving a meeting or payment to another company adds the customer there.
- **Requests:** an email is matched to a customer by email address first, then by name. It goes to that customer's company with their rate, even if you're looking at another company, and shows *לקוח · Tokyo*. When a request is booked, the sender is added to the company's customers with their email.
- **Your existing customers** (hourly rates, meeting customers and income payment customers) are added to each company's list automatically the first time you open the new version.


## Money requests (Requests tab)

Besides meetings, the Requests tab understands two kinds of money messages, in Hebrew (and English), from Gmail or a pasted WhatsApp/SMS:

- **חשבונית / חיוב לקוח** (invoice): a customer asks for an invoice or a receipt, asks how to pay (`איך אני יכול לשלם לך`, `פרטי תשלום`), or says they've paid (`העברתי לך 800 ₪`). It records an **income** payment for the customer in the right company, pending or paid. With no amount in the message, it offers the customer's past meetings that weren't paid yet. Their existing pending payments are used (and marked paid if the customer paid), so nothing is charged twice.
- **בקשה להעברת כסף** (transfer): someone asks you to pay them (`תעביר לי 350 ש"ח עבור החומרים עד יום חמישי`, `מגיע לי 2.5 אלף שקל`). It records an **expense** with a category, pending until the date asked for, or paid today if you choose *כבר העברתי*. A task is also added in Tasks as soon as the request arrives (pasted or from Gmail), for example *העברת ₪350 לדני כהן עבור החומרים*, due on the date asked for and marked high priority when that is within 2 days. Recording the transfer updates the task (and completes it if you already paid); dismissing the request removes the task if it is not done.
- The amount (`1,200 ₪`, `₪500`, `500 ש״ח`, `2.5 אלף`, `אלפיים`, `על סך 800`, `$300`), what it's for (`עבור …`, `על ה…`, `בגין …`) and the date are read from the message. Everything can be edited before saving.
- The reply is written in the customer's language. The app records the payment; it doesn't move money or create the invoice document itself.

## Description and details window

- The new/edit window for a task or a payment has two tabs: **פרטים** (the fields) and **תיאור**, a long free-text description (steps, contacts, links, what was agreed). A dot on the tab shows that there is a description. It is saved as `description` on the task or payment; older items simply have none.
- In Tasks and Payments, rows with a description show **☰**. **Double-click** a row (or choose *כל הפרטים* in its ••• menu, which also works on phones) to open a window with every field and the full description, with links clickable. From there, *עריכה* opens the item for editing, and *הוספת תיאור* goes straight to the description tab.
- Search in Tasks and Payments also looks in the description.
- Tasks and payments created from a request (a transfer task, or a recorded invoice/transfer) keep the original message as their description.

## Due date and creation date

- The task form has **תאריך יעד** and the payment form has **תאריך יעד לתשלום**. Both start on the item's date and follow it until you change them by hand.
- Every task and payment row shows a line under the name: *יעד: …* (red with *באיחור* when an open task or an unpaid payment is past it) and *נוצר: …*. The details window shows both, with the creation time.
- The creation date is recorded automatically (`createdAt`). Items saved before this have it worked out from their id, which was made from the time they were created. Older payments without a due date are due on their date.

## Tasks by customer

- The Tasks toolbar has a customer picker (**כל הלקוחות**, then each customer with their number of tasks). It lists the customers of the company you are looking at, plus any customer name used on a task. Names match regardless of capitals and extra spaces. It works together with the tabs, the search and the sort.
- In the Customers tab, each card has **כל המשימות של הלקוח (N) ←**, and in the summary table the customer's name is a link. Both open Tasks on the *הכול* tab, filtered to that customer (switching to the customer's company if you are looking at a different one).

## Customer summary table and Excel export

In *לקוחות*, switch to *טבלת סיכום* to see one row per customer (per company), with a totals row:

- **Invoices** (income payments): how many and how much in all, charged (paid), and not charged yet (pending).
- **Meetings that took place:** how many, total hours, how much to charge for them, how much was charged (has an invoice) and how much is not charged yet.
- **Totals:** to charge = all invoices + meetings with no invoice yet; charged = paid invoices; not charged yet = pending invoices + meetings with no invoice. A meeting's invoice is counted once, not twice.

Pick a company in *סיכום עבור* above the table (or *כל החברות*) to see and export only that company; it is the same choice as the company chips at the top. The table also follows the search box. *ייצוא לאקסל* downloads the same table as a real `.xlsx` file (right-to-left, money in the chosen currency, bold totals row). The file is made in the browser by `xlsx.js`; no data leaves your computer.

## Meeting charges by hourly rate (local version)

- **Hourly rate per customer:** each customer has their own price per hour, separately in each company. Set it in the *פגישות וחיובים* tab under *תעריף לשעה לפי לקוח*, or in the task form.
- **The charge = rate × meeting length.** For example, Tokyo's meeting with Toshiba (₪100 per hour) lasting 1.25 hours is charged ₪125, and Malka's meeting with LG (₪200 per hour) lasting 1.5 hours is charged ₪300. The length can be written as `1.25h`, `1:15`, `1ש 15ד` or `שעה וחצי`.
- **In the task form:** choose the customer (לקוח) and their rate fills in. The form shows the calculation, for example *לחיוב: 1.25 שעות × ₪100 לשעה = ₪125*. If you type a different rate, you can save it as the customer's new rate, or keep it for this meeting only.
- **Added automatically:** when you add a task with a customer who has a rate (or book a meeting from Requests), its payment is calculated and added to Payments as pending. Editing the task updates the pending payment, and deleting or cancelling the task removes it (*ביטול* brings both back). Paid payments are never changed. If you delete the payment itself, it isn't added again. Tasks with no customer or no rate add nothing.
- **Charging by hand** (tasks from before this, or whose payment was deleted): a meeting shows *חיוב ₪125* with the calculation next to it. Pressing it, or *חיוב הפגישה* in the ••• menu, adds a pending income payment for that customer in the same company, with the calculation in its note. The meeting then shows *חויב · ממתין*, and *שולם* once the payment is marked paid. If you change the length of a meeting whose charge is still pending, the payment amount changes too.
- **Changing a rate** affects meetings that weren't charged yet. Charges already made keep their amount.
- **Totals by company:** the *פגישות וחיובים* tab shows, for each company, the number of meetings, hours, total, charged, paid and not charged yet, plus a total for all companies. *חיוב פגישות שהתקיימו* charges every past meeting of that company that wasn't charged yet, after showing the list and the total.
- Meetings booked from the Requests tab get the customer and their rate, which you can change before booking.

## Google Calendar

- **Direct connection:** with Google Calendar connected, *Add to Google Calendar* creates the event right away, with the title, start and end time, notes, priority and due date.
- **Moves stay in sync:** when you move or edit a task, its calendar event moves with it. If the update fails, the button turns red and reads *Update Google Calendar*, so you can try again.
- **Without the connection:** the button opens a ready-filled event in Google Calendar instead, and you press Save there.
- **Calendar file:** an .ics button on each task, and *Export to calendar* for all the tasks on screen. The files work with Google Calendar, Outlook and Apple Calendar.

## Customer payments

- **Record a payment:** customer name (suggested from customers you already have), amount, date, status (Paid or Pending) and an optional note, such as an invoice number.
- **Totals for all payments:** the top of the screen shows the total of all payments, the amount received, the amount pending and the number of customers.
- **Per-customer totals:** each customer has a card with their total, number of payments, amount received and amount pending. *Show payments* lists only that customer's payments.
- **Expenses (money out):** in the local version, the payment form has *Income · money in* and *Expense · money out*. An expense has *Paid to*, a category (rent, software, equipment, suppliers, marketing, travel, salaries, taxes, other), amount, date, status (Paid, or Pending if you still have to pay it) and a note. Expenses show in red with a minus sign.
- **Tabs:** All, Income, Expenses, Paid and Pending. On the Expenses tab the button reads *+ Add expense*, and the side panel shows expenses by category instead of customers.
- **Totals:** Income (and how much was received), Expenses (and how much is still to pay), Net profit (income minus expenses, red when negative) and Pending (to receive and to pay). They follow the company you're looking at.
- **Payment from a PDF:** *Upload PDF* (or drop a PDF on the payments list) reads an invoice or receipt, in English or Hebrew, and opens a new payment with the customer, amount, date, invoice number and status filled in. Check the details and press *Save payment*. On the Expenses tab, a PDF becomes an expense, paid to whoever issued it (the name at the top). Switching between income and expense in the form swaps the name. Receipts (קבלה, "paid") come in as Paid, everything else as Pending. If something isn't found, the form says what to fill in. Scanned PDFs that are only a picture can't be read. Only the first 5 pages are read, and the file stays on your device.
- **Managing payments:** filter by All, Paid or Pending, search, switch a payment between paid and pending in one click, edit, or delete with undo.
- **Currency:** choose ₪ ILS, $ USD, € EUR or £ GBP. One currency applies to all payments.
- **Export:** download all payments as a CSV file that opens in Excel or Google Sheets.

## Reschedule requests from customers

The Requests section finds customers asking to move a meeting, checks whether the new time is free, and replies once you approve. Nothing changes and nothing is sent until you press a button.

1. **Find the request.** *Check email* reads the last 14 days of your Gmail inbox and picks out requests such as "change our meeting from Sunday 14:00 to Monday 11:00". For WhatsApp, paste the customer's message and press *Check message*.
2. **Match the task.** The app finds the meeting the customer means. You can pick a different task or create a new one.
3. **Check the time.** The app shows *Free* or *Taken*, based on your tasks and your Google Calendar. It lists anything in the way and suggests the nearest free times.
4. **Approve or suggest.** *Approve & reply* moves the task and its calendar event. *Suggest a different time* offers one of the free times, or any date and time you pick, without changing your schedule.
5. **Reply.** The app writes a short reply in the customer's language, which you can edit.
   - Email: *Send reply* answers in the same Gmail conversation, or *Save as draft* keeps it in your drafts.
   - WhatsApp: *Open in WhatsApp* opens the message ready to send, addressed to the customer if you add their number. You can also *Copy* it.

**Limits:**
- Email is checked only when you press the button with the app open.
- Each email is checked once, so a new request needs a new email.
- The app can't send WhatsApp messages by itself. You press send in WhatsApp.
- Gmail, Google Calendar and Claude each ask for your permission the first time you use them. Open the app on its own page to see these prompts.

### Meeting requests in the local version

In the local version (`index.html`, code in `requests.js`), the Requests tab works with your own Gmail through your Google sign-in.

- **Check email** looks through the last 14 days of your inbox for emails about **booking a new meeting, changing a date or time, or cancelling**, in English and Hebrew. Your own emails, promotions and unrelated emails (such as invoices) are skipped, and each email is looked at only once.
- **One customer only:** choose a customer in *חיפוש מיילים ובקשות של* above the list. *Check email* then looks only at emails from that customer's address (or with their name as the sender), and the list shows only their requests. All their emails from the last 14 days are looked at, even without the usual words. A customer without an email address is searched by name only.
- **Meeting length:** the length asked for, such as "לשעתיים", "שעה וחצי", "חצי שעה", "45 דקות", "3 שעות", "for 1.5 hours" or "an hour and a half", fills in the meeting's length (one hour if none is given). It is used to check for conflicts, to suggest free times and to work out the charge.
- **A day without a time** ("ביום רביעי"): the suggested free times start on that day.
- **What it understands:** the request type and the dates and times in the message, such as "tomorrow", "Thursday at 3pm", "24/12 at 14:30", "instead of…", "ביום רביעי בשעה 10:00", "מחר" and "במקום". It finds the meeting in your tasks by date, time or the customer's name. You can change the type, the meeting, the date and the time before replying.
- **Checking the time:** *Free* or *Taken*, based on your tasks and your Google Calendar. Anything in the way is listed. When the time is taken, the app picks **Suggest another time** and offers the nearest free times in working hours (9:00–18:00, Sunday–Thursday in Israel, otherwise Monday–Friday). You can also pick any other date and time.
- **Replying:** the reply is written in the customer's language (Hebrew or English) and you can edit it. One button does both steps:
  - *Book & send reply* adds the meeting as a task (in the customer's company if they are a customer) and to Google Calendar.
  - *Move meeting & send reply* moves the task and its calendar event.
  - *Cancel meeting & send reply* deletes the task and its calendar event, after you confirm.
  - *Suggest this time & send reply* offers the free times and leaves your schedule unchanged.
- The reply is sent from your Gmail **in the same conversation** as the customer's email.
- **WhatsApp or SMS:** *Paste message* takes the customer's name and message. The button copies the reply so you can paste it in WhatsApp, and handled messages have *Open in WhatsApp*.
- **Open / Handled:** handled requests show what was done and the reply. *Reopen* lets you handle a request again, and *Dismiss* drops one without changing or sending anything. The number on the Requests icon counts open requests.

**Setup (once), in Google Cloud Console for the same project as the client ID:**
1. Turn on the [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) (and the Google Calendar API, if it isn't on yet).
2. On the OAuth consent screen, under **Data access**, add the scopes `.../auth/gmail.readonly` and `.../auth/gmail.send`.
3. The first time you press *Check email*, Google asks you to allow reading and sending email and using your calendar. Tick all the boxes.

Your emails are read in the browser only. The app saves just the requests it found, on this device, and nothing is sent anywhere except your replies through Gmail.

## Requirements

- A Claude account. Open the app inside Claude to use the account features.
- Gmail and Google Calendar connected to Claude, for the email and calendar features. Without them, tasks, payments and pasted messages still work.

## Possible next steps

- Link tasks to customers, so you can see the work and the payments for each customer together.
- Check email automatically on a schedule, so requests are waiting when you open the app.
- Store customer details, such as phone and email, and send payment reminders.


## The website (other users, other computers)

The app runs in two places:

- **localhost** (`npx serve -l 8000 .`): for building and testing. Data stays in that browser only, and new accounts get sample data.
- **The website** (https://orbit-manager-6e3f9.web.app, Firebase project `orbit-manager-6e3f9`; sign-in uses the OAuth client in Google Cloud project `balmy-metrics-386416`): for real users. Each person signs in with their own Google account. Their data is saved in their own space in the cloud (Firestore, `users/{uid}/data`), so it is there on any computer. No one can read anyone else's data (`firestore.rules`). Signing out saves what's left and removes that account's data from the browser. Each account on a computer has its own Firebase session (`accounts.js`, `cloud.js`). A small chip at the top shows *נשמר בענן*, *שומר…* or *לא נשמר – מנסה שוב*.

**Version and update notice:** the version (`ORBIT_VERSION` in `version.js`) shows under the user's name and on the sign-in screen. `deploy.ps1` copies it into `version.json`. Open copies of the app check that file every minute (and when the tab comes back into view); when the number changed they show *גרסה חדשה זמינה – לחצו לרענון*. The refresh saves any pending changes to the cloud first. Raise the version before each publish.

**Publishing changes:** check a change on localhost, then run `.\deploy.ps1`. Everyone gets the new version the next time they open or reload the site.

### One-time setup

1. **Firebase project:** at https://console.firebase.google.com, choose *Add project* and pick the existing Google Cloud project (the one with the OAuth client).
2. **Web app:** in Project settings → Your apps, add a Web app. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `firebase` in `config.js`.
3. **Sign-in:** in Authentication → Sign-in method, enable **Google**. Under *Safelist client IDs from external projects*, add the client ID from `config.js`.
4. **Database:** in Firestore Database, choose *Create database* (production mode, a nearby location such as `europe-west`).
5. **OAuth client:** in Google Cloud Console → Credentials → the OAuth client, add `https://<projectId>.web.app` and `https://<projectId>.firebaseapp.com` to *Authorized JavaScript origins*.
6. **Users:** while the OAuth consent screen is in *Testing*, add every user's Gmail address under *Test users* (up to 100). Gmail access is a restricted permission, so leave the app in Testing.
7. **Publish:** run `npx firebase-tools login` once, then `.\deploy.ps1`.

If two computers change the same list (for example tasks) at the same time, the last save wins. The other computer sees the change when it reloads.
