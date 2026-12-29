# Hyphi blog

One post is one file in `posts/`. The file name is the address: `posts/new-stem-case.md` becomes `hyphi.art/blog/new-stem-case/`.

## Add a post

1. Copy `posts/dance-continua.md` and change the details at the top.
2. Put the pictures in `img/`. Use JPEG files, 1200 px wide or more, less than 300 KB each. Remove location data. Do not use a picture that shows other people's faces unless they agreed.
3. Run `node scripts/blog.mjs`. It builds the post, the list and the RSS feed.
4. Commit the post, the pictures and the built files. `npm test` fails if the built files are old.

| Detail | Use |
| --- | --- |
| `title`, `summary` | The title, and one or two sentences for the list, shared links and the email |
| `date` | Empty: the post is a draft. It shows on previews and is hidden on hyphi.art. `YYYY-MM-DD`: the post is out |
| `email` | `no`: blog only. `yes`: the post can also go to the email list |
| `image`, `alt` | The first picture, also used when the link is shared, and a description of it |
| `credit` | Optional photo credit |

Text can have `## headings`, lists that start with `- `, `**bold**`, `*italic*`, `[links](https://...)` and `![description](picture.jpg)`. A line such as `[ask: What did people say?]` marks a gap for Skyler. A post with a gap cannot get a date.

## Blog and email list

Every announcement goes on the blog. Only big news also goes to the email list, because the list is "really sparse" (Skyler, 2026-12-22). `email: no` is the normal setting.

To send a post to the list:

1. Set `email: yes` and a date, build, and wait until the post is live. The email uses the picture on hyphi.art.
2. Run `MAIL_FOOTER_ADDRESS="..." node scripts/blog.mjs email <slug> > post-ready.html`. The script stops if the post is a draft, says `email: no`, or there is no mailing address.
3. In Brevo, make a campaign for the "Hyphi updates" list. Select "Paste your code" and paste the file. Use the post's title as the subject.
4. Send a test to yourself. Only Skyler sends the campaign. Nothing here sends email.
