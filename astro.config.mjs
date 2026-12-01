// @ts-check
import { defineConfig } from 'astro/config';
import fs from 'node:fs';
import tailwindcss from '@tailwindcss/vite';

const hasCustomDomain = fs.existsSync('./public/CNAME');

// https://astro.build/config
export default defineConfig({
  site: hasCustomDomain ? 'https://' + fs.readFileSync('./public/CNAME', 'utf-8').trim() : 'https://4rx7vist.github.io',
  // This is a GitHub user site (`4rx7vist.github.io`), so GitHub Pages serves
  // the build from the domain root. A project-site base such as `/Port_Vault`
  // makes every stylesheet, script, image, and internal link return 404.
  base: '/',
  output: 'static',
  trailingSlash: 'always',
  vite: {
    plugins: [tailwindcss()]
  }
});
