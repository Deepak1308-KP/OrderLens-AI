from pathlib import Path
from django.conf import settings

SAMPLE_ORDER_CATALOG: list[dict] = [
    {
        "id": "sample-01-neat-kirana",
        "title": "Neat Notebook Order (Daily Kirana)",
        "filename": "sample_01_neat_kirana.png",
        "handwriting_style": "Clean Blue Gel Pen on Ruled Paper",
        "description": "Clear household grocery list with explicit pack sizes and quantities.",
        "highlights": ["Clear sizes", "High-confidence matching", "5 staple items"],
        "lines": [
            "1. Parle-G 100g - 4 pkt",
            "2. Tata Salt 1kg - 2",
            "3. Aashirvaad Atta 5kg - 1 bag",
            "4. Surf Excel 1kg - 2 pkt",
            "5. Maggi 70g - 6",
        ],
        "paper": "ruled_white",
        "ink": (24, 58, 138),
        "tilt": -0.8,
        "messy": False,
    },
    {
        "id": "sample-02-cursive-abbreviations",
        "title": "Quick Shopkeeper Abbreviations",
        "filename": "sample_02_cursive_abbreviations.png",
        "handwriting_style": "Fast Cursive Pen on Cream Pad",
        "description": "Uses common retail shorthand like 'Colgt paste', 'Rin pwd', and 'Lux sabun'.",
        "highlights": ["Abbreviation handling", "Hindi-English mix", "Missing size on 1 line"],
        "lines": [
            "Colgt paste 100g x 2",
            "Parle G 2 box",
            "Lux sabun 100g - 4",
            "Rin pwd 500g - 3 pkt",
            "Amul butter 100g - 2",
        ],
        "paper": "cream_pad",
        "ink": (18, 24, 38),
        "tilt": 1.2,
        "messy": True,
    },
    {
        "id": "sample-03-spelling-mistakes",
        "title": "Phonetic & Spelling Variations",
        "filename": "sample_03_spelling_mistakes.png",
        "handwriting_style": "Felt Marker on Plain Slip",
        "description": "Contains common spelling mistakes like 'Britania Goodday', 'Ashirwad', 'Safola'.",
        "highlights": ["Fuzzy spelling correction", "Brand typo tolerance", "Oils & biscuits"],
        "lines": [
            "Britania Goodday 150g - 4 pkt",
            "Ashirwad ata 5kg - 1",
            "Safola oil 1L - 2 pouch",
            "Magi noodles 70g - 5",
            "Lifebouy soap 125g - 3",
        ],
        "paper": "plain_offwhite",
        "ink": (30, 41, 59),
        "tilt": -1.5,
        "messy": True,
    },
    {
        "id": "sample-04-missing-sizes",
        "title": "Missing Pack Sizes (Needs Variant Choice)",
        "filename": "sample_04_missing_sizes.png",
        "handwriting_style": "Pencil Note on Kraft Paper",
        "description": "Customer omitted pack sizes on multi-variant items to test safe ambiguity flagging.",
        "highlights": ["Missing size detection", "Variant selector prompt", "No guessed sizes"],
        "lines": [
            "Surf Excel - 2 pkt",
            "Parle-G - 5",
            "Colgate toothpaste - 2",
            "Tata Tea Gold - 1",
            "Vim bar 200g - 3",
        ],
        "paper": "kraft",
        "ink": (48, 48, 52),
        "tilt": 0.9,
        "messy": True,
    },
    {
        "id": "sample-05-unclear-unreadable",
        "title": "Smudged & Unreadable Lines",
        "filename": "sample_05_unclear_unreadable.png",
        "handwriting_style": "Smudged Ink on Bill Slip",
        "description": "Includes crossed-out/smudged lines alongside legible items to test unreadable flagging.",
        "highlights": ["Unreadable line flagging", "Low-confidence warning", "Manual override test"],
        "lines": [
            "Lux soap 100g - 3",
            "~~smudged~~ 2 pkt",
            "Everest haldi 100g - 2",
            "?? scribbled ?? - 4",
            "Tata Salt 1kg - 1",
        ],
        "paper": "ruled_white",
        "ink": (15, 23, 42),
        "tilt": 1.6,
        "messy": True,
        "smudge_lines": [1, 3],
    },
    {
        "id": "sample-06-not-in-catalogue",
        "title": "Out-of-Catalogue Specialty Items",
        "filename": "sample_06_not_in_catalogue.png",
        "handwriting_style": "Fine Black Pen on Grid Pad",
        "description": "Mixes standard grocery items with specialty products absent from the catalogue.",
        "highlights": ["Product-not-found state", "Mixed catalogue + custom", "Manual item add"],
        "lines": [
            "Amul Butter 100g - 2",
            "Organic Quinoa Imported 500g - 1",
            "Vim Bar 200g - 4",
            "Homemade Mango Pickle Jar - 1",
            "Dettol soap 125g - 2",
        ],
        "paper": "grid_pad",
        "ink": (20, 20, 20),
        "tilt": -0.6,
        "messy": False,
    },
    {
        "id": "sample-07-mixed-units-bulk",
        "title": "Wholesale Bulk Shop Order",
        "filename": "sample_07_mixed_units_bulk.png",
        "handwriting_style": "Bold Blue Marker on Memo Sheet",
        "description": "Larger wholesale quantities with bags, pouches, bottles, and multipacks.",
        "highlights": ["Bulk quantities", "Multiple unit types", "High order value"],
        "lines": [
            "India Gate Basmati 5kg - 2 bag",
            "Fortune Sunflower Oil 1L - 6 pouch",
            "Tata Salt 1kg - 10 pkt",
            "Harpic 500ml - 3 btl",
            "Toor Dal 1kg - 4 pkt",
        ],
        "paper": "cream_pad",
        "ink": (17, 62, 130),
        "tilt": 0.4,
        "messy": False,
    },
    {
        "id": "sample-08-missing-qty-tilted",
        "title": "Tilted Counter Slip (Missing Quantity)",
        "filename": "sample_08_missing_qty_tilted.png",
        "handwriting_style": "Hurried Ballpoint on Tilted Slip",
        "description": "Slightly rotated note where one item is missing its quantity.",
        "highlights": ["Missing quantity check", "Rotated image test", "Beverages & care"],
        "lines": [
            "Nescafe 45g - 1 jar",
            "Dove soap 100g",
            "Bournvita 500g - 2",
            "Good Knight 45ml - 2",
            "Amul Taaza 1L - 3",
        ],
        "paper": "plain_offwhite",
        "ink": (38, 38, 120),
        "tilt": -2.4,
        "messy": True,
    },
]


def get_sample_orders_list() -> list[dict]:
    return [
        {
            "id": item["id"],
            "title": item["title"],
            "filename": item["filename"],
            "image_url": f"/sample-orders/{item['filename']}",
            "handwriting_style": item["handwriting_style"],
            "description": item["description"],
            "highlights": item["highlights"],
        }
        for item in SAMPLE_ORDER_CATALOG
    ]


def get_sample_file_path(sample_id: str) -> tuple[dict, Path]:
    for item in SAMPLE_ORDER_CATALOG:
        if item["id"] == sample_id:
            return item, settings.SAMPLE_ORDERS_DIR / item["filename"]
    raise FileNotFoundError(f"Sample order '{sample_id}' does not exist.")
