import { getTranslations } from "next-intl/server";
import { OceanLab } from "@/components/ocean-lab/lab";
import { anchors, thoughtAnchors, thoughtZh } from "@/components/ocean-lab/config";
import { oceanCopy } from "@/components/ocean-lab/copy";
import styles from "@/components/ocean-lab/ocean.module.css";
import { ambientThoughtRegistry } from "@/data/ambient-thoughts";
import { getLocalizedProjects } from "@/data/i18n";
import { publicPath } from "@/i18n/paths";
import { localizedMetadata } from "@/i18n/metadata";
import { setStaticLocale, type LocaleParams } from "@/i18n/locale";
export async function generateMetadata({
  params
}: {
  params: LocaleParams;
}) {
  const locale = await setStaticLocale(params),
    copy = oceanCopy[locale];
  return localizedMetadata(locale, "/lab/ocean", {
    title: copy.title,
    description: copy.scene
  }, {
    noindex: true,
    alternates: false
  });
}
export default async function OceanPage({
  params
}: {
  params: LocaleParams;
}) {
  const locale = await setStaticLocale(params);
  const records = getLocalizedProjects(locale);
  const t = await getTranslations({
    locale,
    namespace: "projects.statuses"
  });
  const projects = records.filter(p => p.slug in anchors).map(p => ({
    slug: p.slug,
    label: p.node,
    href: publicPath(locale, `/projects/${p.slug}`)
  }));
  const thoughts = ambientThoughtRegistry.filter(th => th.id in thoughtAnchors).map(th => ({
    id: th.id,
    label: locale === "zh-Hans" ? thoughtZh[th.id] ?? th.label : th.label
  }));
  return <main id="main">
    <div data-theme="dark"><OceanLab locale={locale} projects={projects} thoughts={thoughts} /></div>
    <section id="ocean-index" className={styles.index} tabIndex={-1}>
      <h2>{oceanCopy[locale].index}</h2>
      <ul>{records.map(p => <li key={p.slug}>
        <a href={publicPath(locale, `/projects/${p.slug}`)}><span>{p.title}</span><small>{t(p.status)}</small></a>
      </li>)}</ul>
    </section>
  </main>;
}
