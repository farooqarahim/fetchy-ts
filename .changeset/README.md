# Changesets

This directory holds [Changesets](https://github.com/changesets/changesets) markdown files that describe changes to `fetchy-ts`.

## Adding a changeset

```sh
npx changeset
```

Pick the packages that changed, the bump type (patch/minor/major), and write a summary. A markdown file lands here and is consumed at release time by `changeset version` and `changeset publish`.

See the [Changesets docs](https://github.com/changesets/changesets/blob/main/docs/intro-to-using-changesets.md) for the full model.
