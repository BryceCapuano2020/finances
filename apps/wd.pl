use POSIX qw(strftime);
use Time::Local;
my %m=(Jan=>1,Feb=>2,Mar=>3,Apr=>4,May=>5,Jun=>6,Jul=>7,Aug=>8,Sep=>9,Oct=>10,Nov=>11,Dec=>12);
while(<>){
  s{\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d+)}{
    my $t=timegm(0,0,12,$3,$m{$2}-1,2026); "".strftime("%a",gmtime($t)).", $2 $3"
  }ge;
  print;
}
