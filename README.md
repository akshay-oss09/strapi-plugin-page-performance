# 📊 Strapi Plugin: Page Performance

See your Google Search Console data inside the Strapi 5 admin panel: clicks, impressions, CTR and average position.

## ✨ Features

- 📈 **Performance screen**, laid out like the Search Console "Performance" report
- 📅 **Date ranges** from 24 hours to 16 months, plus custom ranges
- 🔍 **Filters** by query, page, country, device and search appearance
- 🗂️ **Tabs** for Queries, Pages, Countries, Devices, Search appearance and Days
- 📥 **Excel export**
- 🏠 **Home page widget** with the last 28 days
- 🔗 **Content matching**: each URL is labelled with its Strapi entry
- 🔒 **Admin only**: available to every signed-in admin user

---

## 📋 Requirements

- Strapi 5
- Node.js 20 or later
- A verified Google Search Console property
- A Google Cloud service account

---

## 📦 Installation

```bash
npm install strapi-plugin-page-performance
```

Configure it in `config/plugins.ts`:

```ts
export default ({ env }) => ({
  'page-performance': {
    enabled: true,
    config: {
      siteUrl: env('GSC_SITE_URL', ''),
      websiteUrl: env('WEBSITE_URL', ''),
      serviceAccountJson: env('GOOGLE_SERVICE_ACCOUNT_JSON', ''),
      cacheMinutes: env.int('PAGE_PERFORMANCE_CACHE_MINUTES', 60),
      contentTypes: [
        { uid: 'api::page.page', path: '/{slug}', titleField: 'title', label: 'Page' },
        { uid: 'api::blog.blog', path: '/blog/{slug}', titleField: 'title', label: 'Blog' },
      ],
    },
  },
});
```

Then rebuild and start Strapi:

```bash
npm run build
npm run develop
```

---

## 🔑 Google setup

You need two things from Google: a **service account key** (from Google Cloud) and access for that account to your **Search Console property**.

### 1. Enable the API

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Go to **APIs & Services → Library**, search for **Google Search Console API** and click **Enable**.

### 2. Create a service account and key

1. Go to **IAM & Admin → Service Accounts → Create service account**.
2. Enter a name, such as `strapi-search-console`, and finish. It needs no project role.
3. Open the new account, then **Keys → Add key → Create new key → JSON**.
4. A `.json` file downloads. Keep it somewhere safe, outside your project.

If you can't create a key, your organisation may block it. Ask your Google Cloud administrator.

### 3. Give the account access in Search Console

1. Open the downloaded file and copy the `client_email` value. It ends in `.iam.gserviceaccount.com`.
2. Open [Search Console](https://search.google.com/search-console) and select your website's property.
3. Go to **Settings → Users and permissions → Add user**.
4. Paste the email, choose **Restricted**, and click **Add**.

You must be an owner of the property to add users.

### 4. Add the variables to `.env`

```env
# Your Search Console property, exactly as Search Console lists it
GSC_SITE_URL=https://www.example.com/
# Public address of your website, used to build page links
WEBSITE_URL=https://www.example.com
# The whole JSON key, on ONE line, inside single quotes
GOOGLE_SERVICE_ACCOUNT_JSON='{"type":"service_account","project_id":"...","client_email":"...","private_key":"..."}'
# Optional: how long Google responses are cached, in minutes
PAGE_PERFORMANCE_CACHE_MINUTES=60
```

**Which `GSC_SITE_URL`?** It depends on your property type:

| Property type in Search Console | Value |
|---|---|
| URL-prefix (listed with `https://`) | `https://www.example.com/` |
| Domain (listed as the domain only) | `sc-domain:example.com` |

Use your live website's property, even when Strapi runs on `localhost`.

### Turning the JSON file into one line

Run one of these, replacing the path with your key file. Each prints the complete `.env` line.

Windows PowerShell:

```powershell
"GOOGLE_SERVICE_ACCOUNT_JSON='" + (Get-Content "C:\path\to\key.json" -Raw | ConvertFrom-Json | ConvertTo-Json -Compress) + "'"
```

macOS or Linux:

```bash
node -e "console.log(\"GOOGLE_SERVICE_ACCOUNT_JSON='\" + JSON.stringify(require(require('path').resolve(process.argv[1]))) + \"'\")" /path/to/key.json
```

The value must start with `'{` and end with `}'`. Don't edit the `\n` characters inside `private_key`.

**Never commit your `.env` file or the JSON key.** On a hosted server, add the same variables in your host's environment settings.

Restart Strapi after changing any of these values.

### 5. Check it works

Open **Page Performance** in the admin sidebar. If there's a problem:

| Message | What to check |
|---|---|
| Google is not configured yet (in the server log) | `GSC_SITE_URL` and `GOOGLE_SERVICE_ACCOUNT_JSON` are set, and `config/plugins` passes them to the plugin |
| `GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON` | The key is on one line, starts with `'{` and ends with `}'` |
| `... has no access` | The `client_email` is added as a user on the property, and `GSC_SITE_URL` matches the property type |
| `Google authentication failed` | The key still exists in Google Cloud and was copied in full |

---

## 🏠 Home page widget

Page Performance appears on the Strapi Home page automatically if you haven't customised it.

**Don't see the widget?** If you've moved, resized or removed Home page widgets before, Strapi keeps your saved layout. Click **Add widget** and choose **Page Performance**. You only need to do this once.

---

## 🔒 Access

Every user who is signed in to the Strapi admin can see the Search Console data. There are no role-based permissions yet.

---

## 🔗 Matching content types to URLs

| Option | Required | Description |
|---|---|---|
| `uid` | Yes | Content type UID, such as `api::blog.blog` |
| `path` | Yes | URL path on your website. `{field}` is replaced by the entry's value; `{url\|slug}` uses the first field that isn't empty |
| `titleField` | No | Field shown as the page title |
| `label` | No | Name shown for this content type |

---

## ℹ️ How the data compares with Search Console

The plugin reads Google's Search Console API, which can lag behind the Search Console website.

- **24 hours:** the API leaves out hours without data and doesn't say where the website's chart ends. The plugin **estimates** the end as 3 hours before the current time.
- **Last update:** taken from the latest hour the API reports, so it can differ from the website.

---

## 🐞 Issues

Report problems in [GitHub Issues](https://github.com/akshay-oss09/strapi-plugin-page-performance/issues).

## 📄 License

[MIT](LICENSE) © OpenSpace Services Pvt. Ltd.
