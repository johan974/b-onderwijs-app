# Design

Process, workflow and architecture:  
- Angular PWA (SPA) repo on Github 
- When pushing a feature branch, the Github Actions does a build and a deploy to Github Pages.
- In the SPA the user may edit any page. After publishing the issues are sent to a Cloudflare worker. 
- Cloudflare is used to validate and open a Github issue. 
- The user approves any Github issues. 
- The user starts building and deploying to the Github Pages test site. 
- When everything is ok, then the maintainer will create a PR and merge to production. 
- The user will see an "Install updates" link to update the SPA. 