"""Read the four standard KLMN pages; emit a review fixture, never app data.

Usage: python scripts/extract-letter-calendar.py INPUT.pdf --year 2027 --output OUTPUT.json
Requires PyMuPDF. This reader deliberately rejects another layout/rotation.
"""
import argparse
import calendar
import datetime
import hashlib
import json
from pathlib import Path
import pymupdf

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('pdf', type=Path)
parser.add_argument('--year', type=int, required=True)
parser.add_argument('--output', type=Path, required=True)
args = parser.parse_args()
doc = pymupdf.open(args.pdf)
result = {'year': args.year, 'source': {
    'filename': args.pdf.name,
    'sha256': hashlib.sha256(args.pdf.read_bytes()).hexdigest(),
    'pages': dict(zip('KLMN', range(1, 5))),
}, 'legend': {'A': 'AGCG', 'D': 'DCOM', 'F': 'FEST'}, 'months': {}}
if len(doc) < 4:
    raise ValueError('The four standard KLMN pages are required')
for page_number, letter in enumerate('KLMN'):
    page = doc[page_number]
    title = ''.join(page.get_text().split())
    if not all(s in title for s in (f'CALENDARIANUAL{args.year}', 'RotacióKLMN', f'Lletra{letter}')):
        raise ValueError(f'Page {page_number+1}: unexpected year, rotation or letter')
    if abs(page.rect.width-841.92) > .1 or abs(page.rect.height-595.32) > .1:
        raise ValueError('Unsupported page layout; review and adapt the reader')
    words = page.get_text('words')
    months = []
    for month in range(1, 13):
        mx = 69.36 + ((month-1) % 4)*180.48
        my = 121.374 + ((month-1) // 4)*123.12
        numbers, marks = {}, {}
        for x0, y0, x1, _y1, text, *_ in words:
            if not (mx <= (x0+x1)/2 < mx+157.92 and my-.1 <= y0 < my+92.16):
                continue
            col = int(((x0+x1)/2-mx)/22.56)
            if text.isdigit():
                week = round((y0-my)/15.36)
                if abs(y0-(my+week*15.36)) >= .1 or (week,col) in numbers:
                    raise ValueError(f'Ambiguous day: {letter}/{month}/{text}')
                numbers[(week,col)] = int(text)
            elif text in ('D','F'):
                week = round((y0-my-7.68)/15.36)
                if abs(y0-(my+week*15.36+7.68)) >= .1 or (week,col) in marks:
                    raise ValueError(f'Ambiguous rest: {letter}/{month}')
                marks[(week,col)] = text
            else:
                raise ValueError(f'Unexpected cell text: {text}')
        statuses = []
        for day in range(1, calendar.monthrange(args.year, month)[1]+1):
            date = datetime.date(args.year, month, day)
            cell = ((day-1+datetime.date(args.year,month,1).weekday())//7, date.weekday())
            if numbers.pop(cell, None) != day:
                raise ValueError(f'Missing/displaced date: {letter}/{date}')
            statuses.append(marks.pop(cell, 'A'))
        if numbers or marks:
            raise ValueError(f'Unassigned cells: {letter}/{month}')
        months.append(''.join(statuses))
    result['months'][letter] = months
args.output.write_text(json.dumps(result, indent=2, ensure_ascii=False)+'\n', encoding='utf-8')
print(f'Extracted {sum(map(len, result["months"]["K"]))} dates per letter, K/L/M/N only.')
print(f'SHA256 {result["source"]["sha256"]}')
