export const cleanBarcode = text => {
  const code = text.replace(/[\s-]/g, '');
  return /^\d{8,14}$/.test(code) ? code : null;
};

// Returns the product name, or null when Open Food Facts does not have it.
export async function lookupName(barcode, signal) {
  const url = `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,product_name_sv,brands`;
  const res = await fetch(url, { signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts: ${res.status}`);
  const { product } = await res.json();
  const name = (product?.product_name_sv || product?.product_name || '').trim();
  if (!name) return null;
  const brand = (product.brands || '').split(',')[0].trim();
  return (brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name).slice(0, 120);
}
