# rettiwt-guide

Teaches Claude to use the rettiwt worker, which reads and posts on X through
your own accounts.

One skill, `use-rettiwt`. Claude loads it by itself when you share an x.com link
or ask about posts, quotes, scheduling or translation, in Arabic or English.
You can also type `/rettiwt-guide:use-rettiwt`.

## Install

In Claude Code:

    /plugin install rettiwt-guide --marketplace EngDawood/rettiwt

It does not connect to X by itself. Connect the rettiwt MCP server first, with
an API key from the dashboard:

    https://rettiwt.engdawood.workers.dev/mcp

Things to ask:

- "ترجم لي هذه التغريدة: <link>"
- "Quote this on muse, in Arabic: <link>"
- "جدول هذه التغريدة بكرة الساعة ٩ الصبح"
- "What's new in my Following feed? Top 10 only."

When Claude writes the text, it shows it to you before posting. Text you wrote
is posted as it is.
