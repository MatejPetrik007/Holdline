# Security policy

Holdline is meant to carry civil-protection alerts, so please report a vulnerability **privately** and give us time to fix it before you publish it.

**How:** write to [bezpecnost@holdline.cz](mailto:bezpecnost@holdline.cz) in Czech, Slovak, German or English. Please do not open a public issue.

**What helps:** the affected part (website, signing tools, protocol, firmware), the commit or version, the steps to reproduce it, and what an attacker gains.

**In scope:** everything in this repository and on <https://holdline.cz>. Problems in Meshtastic itself belong to [its maintainers](https://github.com/meshtastic/firmware/security); tell us as well if they affect Holdline.

**Please do not** transmit test attacks on a radio channel that other people use, load-test the website, or look at other people's data.

## Supported versions

There is no production release yet. The builds on the website are test and demo builds: they trust a public development key and are not for deployment. Fixes go to `main`.
