# How to keep your websites running

This guide needs no technical knowledge, no Claude and no paid service.

| Website | Address | Project on GitHub |
|---|---|---|
| FundVaani | fundvaani.in | mf-tracker |
| Abhyas | abhyas.fundvaani.in | abhyas |
| Common Ground | commonground.fundvaani.in | common-ground |
| Hisaab | hisaab.fundvaani.in | hisaab |

## What happens by itself

- **Data updates.** FundVaani updates twice a day, and its news during the day. Common Ground and Abhyas update twice a day. Hisaab has no outside data, so there is nothing to update.
- **Gaps are refused.** If a source sends incomplete data, FundVaani keeps showing the last good copy of that section.
- **A watchdog checks all four sites** at about 10:10 am and 9:10 pm. If FundVaani's data or news is stuck, it restarts the job.
- **You get an email** from GitHub if something does not mend by itself. The title is "Your websites need a look". It says what is wrong and what to do. It closes by itself when all is fine.

**No email means nothing to do.**

## Once a year: 10 minutes

1. **Check the domain.** fundvaani.in is paid until **9 December 2029**. If it expires, all four websites stop. Renew it at domainindia.com. The watchdog also reminds you 75 days before.
2. **Check that alerts reach you.** Open [the watchdog](https://github.com/shekhartejwani/mf-tracker/actions/workflows/health.yml), press **Run workflow**, tick **Send a test alert email**, and press the green button. An email should come within a few minutes.
3. **Keep a copy of each project.** Open the project on GitHub, press the green **Code** button, then **Download ZIP**.
4. **Check that you can sign in** to GitHub and Domain India, and that both have your current email and phone number. Without these two accounts nobody can repair anything.

## If you get an alert email

Do what the email says. It is nearly always one of these.

### Restart a job

1. Open the link in the email.
2. Press **Run workflow**, then the green **Run workflow** button.
3. Wait 30 minutes and open the website again.

### A job is switched off
If the same page shows an **Enable workflow** button, press it. Then restart the job as above.

### A website does not open

1. Try another phone or network.
2. Look at githubstatus.com. If GitHub has a problem, just wait.
3. Open the project on GitHub, then **Settings**, then **Pages**. **Custom domain** should show the website's address, and **Branch** should show **main**. (For FundVaani, **Source** shows **GitHub Actions** instead.)
4. Check at Domain India that the domain has not expired.

### An email titled "Bump the tools group"
GitHub is offering newer versions of the tools behind the daily jobs. Open it, scroll down, press **Merge pull request**, then **Confirm merge**. If a daily job fails after that, open the same page and press **Revert**, then merge the new request it makes.

## When the code itself needs a change

Sometimes a source such as AMFI, BSE or SEBI changes its website. No automatic system can repair that. The site keeps showing the last good data, so there is no rush. Someone has to change a few lines.

Ask a free AI chat (most have a free plan) or any freelance web developer. Copy this message and paste the alert email under it:

> My website's code is public at https://github.com/shekhartejwani/mf-tracker. It is plain JavaScript run by GitHub Actions. I got the alert below. Please find which build file reads this source, tell me what changed, and give me the complete corrected file. I will replace it on GitHub myself. Do not add any paid service.

To replace a file on GitHub:

1. Open the file and press the **pencil** icon.
2. Select everything, delete it, and paste the new file.
3. Press **Commit changes**, twice.

**To undo it:** open the file, press **History**, open the version from before the change, press **Raw**, copy everything, and paste it back in the same way.

If FundVaani's main data is broken by a change, it is not published, and the last good version stays live.

## Please do not

- Delete or rename any of the four projects, or make them private. The websites would stop.
- Delete the branches **live-data** and **status** in mf-tracker. The news and the watchdog use them.
- Change the existing records at Domain India.
- Share your GitHub password or a sign-in code with anyone who is helping you.

## People's own data is separate

- **Hisaab:** all lending records are only on the phone they were entered on. Use **Save backup file** in its Settings once a month, and send the file to yourself.
- **Abhyas:** progress is also only on that phone or computer. Settings has a backup too.

GitHub has no copy of either, so a lost phone without a backup means lost records.

## What it costs

GitHub's hosting and jobs are free for public projects today. The domain is the only bill.
