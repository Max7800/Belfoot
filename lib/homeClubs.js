export async function loadHomeClubs(db, clubIds) {
  const ids = [...new Set(clubIds.filter(Boolean))];
  const clubs = {};
  for (let index = 0; index < ids.length; index += 400) {
    const { data, error } = await db.from("clubs")
      .select("id,name,logo_url,team_type,national_followed,national_category,ext").in("id", ids.slice(index, index + 400));
    if (error) throw error;
    for (const club of data || []) clubs[club.id] = club;
  }
  return clubs;
}
