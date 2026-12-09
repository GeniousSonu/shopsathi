import pg from 'pg';

const { Client } = pg;
const fixMode = process.argv.includes('--fix');
const dbUrl =
  process.env.DATABASE_URL ??
  process.env.TEST_DATABASE_URL ??
  'postgres://postgres:postgres@localhost:54329/tillivo_test';

async function main() {
  const client = new Client({ connectionString: dbUrl });
  await client.connect();

  try {
    const dupBiz = await client.query(`
      select org_id, lower(btrim(name)) as norm_name, count(*)::int as cnt
      from public.businesses
      where deleted_at is null
      group by org_id, lower(btrim(name))
      having count(*) > 1
    `);

    const dupCats = await client.query(`
      select business_id, lower(btrim(name)) as norm_name, count(*)::int as cnt
      from public.categories
      where deleted_at is null
      group by business_id, lower(btrim(name))
      having count(*) > 1
    `);

    let fixedBusinesses = 0;
    let fixedCategories = 0;

    if (fixMode) {
      const bizRes = await client.query(`
        delete from public.businesses b
        where b.id in (
          select b2.id
          from public.businesses b2
          join (
            select org_id, lower(btrim(name)) as norm_name, min(created_at) as min_created
            from public.businesses
            where deleted_at is null
            group by org_id, lower(btrim(name))
            having count(*) > 1
          ) dup
            on b2.org_id = dup.org_id
           and lower(btrim(b2.name)) = dup.norm_name
           and b2.created_at > dup.min_created
          where b2.deleted_at is null
            and not exists (select 1 from public.products p where p.business_id = b2.id)
            and not exists (select 1 from public.bills bl where bl.business_id = b2.id)
            and not exists (select 1 from public.stock_movements sm where sm.business_id = b2.id)
        )
      `);
      fixedBusinesses = bizRes.rowCount ?? 0;

      const catRes = await client.query(`
        delete from public.categories c
        where c.id in (
          select c2.id
          from public.categories c2
          join (
            select business_id, lower(btrim(name)) as norm_name, min(created_at) as min_created
            from public.categories
            where deleted_at is null
            group by business_id, lower(btrim(name))
            having count(*) > 1
          ) dup
            on c2.business_id = dup.business_id
           and lower(btrim(c2.name)) = dup.norm_name
           and c2.created_at > dup.min_created
          where c2.deleted_at is null
            and not exists (select 1 from public.products p where p.category_id = c2.id)
        )
      `);
      fixedCategories = catRes.rowCount ?? 0;
    }

    console.log(
      JSON.stringify({
        mode: fixMode ? 'fix' : 'dry-run',
        duplicateBusinessGroups: dupBiz.rows.length,
        duplicateCategoryGroups: dupCats.rows.length,
        fixedEmptyBusinesses: fixedBusinesses,
        fixedEmptyCategories: fixedCategories,
      }),
    );
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

